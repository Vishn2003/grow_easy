import { Readable } from 'stream';
import csv from 'csv-parser';
import { mapBatchToCRM } from '../services/geminiService.js';

// Parse CSV file buffer to headers and rows
export function parseCSV(buffer) {
  return new Promise((resolve, reject) => {
    const results = [];
    let headers = [];
    const stream = Readable.from(buffer);
    
    stream
      .pipe(csv())
      .on('headers', (headerList) => {
        headers = headerList;
      })
      .on('data', (data) => results.push(data))
      .on('end', () => {
        resolve({ headers, rows: results });
      })
      .on('error', (err) => {
        reject(err);
      });
  });
}

// Helper for sleep (used in retry backoff)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Core validation and formatting logic for mapped CRM records.
 * Extracted to allow unit testing without mocking external API calls.
 */
export function processAndValidateMappedRecords(mappedRecords, rawRecords) {
  const importedRecords = [];
  const skippedRecords = [];

  if (!Array.isArray(mappedRecords)) {
    return { importedRecords, skippedRecords };
  }

  mappedRecords.forEach((mapped) => {
    if (!mapped) return;

    const rawIdx = mapped.raw_index;
    const rawRecord = rawRecords[rawIdx] || {};

    // Safe helper to convert any value to trimmed string
    const safeTrim = (val) => {
      if (val === undefined || val === null) return '';
      return String(val).trim();
    };

    // Get primary fields
    let email = safeTrim(mapped.email);
    let mobile = safeTrim(mapped.mobile_without_country_code);
    let countryCode = safeTrim(mapped.country_code);
    let name = safeTrim(mapped.name);
    let createdAt = safeTrim(mapped.created_at);
    let crmStatus = safeTrim(mapped.crm_status || 'GOOD_LEAD_FOLLOW_UP');
    let dataDataSource = safeTrim(mapped.data_source);
    let crmNote = safeTrim(mapped.crm_note);

    // 1. Skip Logic: If record has NEITHER email NOR mobile number, skip it.
    if (!email && !mobile) {
      skippedRecords.push({
        raw_record: rawRecord,
        reason: 'Missing both email and mobile number'
      });
      return;
    }

    // 2. Multiple Emails: use the first email. Append remaining to crm_note.
    if (mapped.emails_extra && Array.isArray(mapped.emails_extra) && mapped.emails_extra.length > 0) {
      const extraEmailsStr = mapped.emails_extra
        .map(e => safeTrim(e))
        .filter(e => e)
        .join(', ');
      if (extraEmailsStr) {
        crmNote = crmNote 
          ? `${crmNote} | [Extra Emails: ${extraEmailsStr}]`
          : `[Extra Emails: ${extraEmailsStr}]`;
      }
    }

    // 3. Multiple Mobile Numbers: use the first mobile. Append remaining to crm_note.
    if (mapped.mobiles_extra && Array.isArray(mapped.mobiles_extra) && mapped.mobiles_extra.length > 0) {
      const extraMobilesStr = mapped.mobiles_extra
        .map(m => safeTrim(m))
        .filter(m => m)
        .join(', ');
      if (extraMobilesStr) {
        crmNote = crmNote
          ? `${crmNote} | [Extra Phones: ${extraMobilesStr}]`
          : `[Extra Phones: ${extraMobilesStr}]`;
      }
    }

    // 4. CRM Status Validation
    const allowedStatuses = ['GOOD_LEAD_FOLLOW_UP', 'DID_NOT_CONNECT', 'BAD_LEAD', 'SALE_DONE'];
    if (!allowedStatuses.includes(crmStatus)) {
      crmStatus = 'GOOD_LEAD_FOLLOW_UP'; // Fallback
    }

    // 5. Data Source Validation
    const allowedSources = ['leads_on_demand', 'meridian_tower', 'eden_park', 'varah_swamy', 'sarjapur_plots'];
    if (!allowedSources.includes(dataDataSource)) {
      dataDataSource = ''; // Leave blank if not matched confidently
    }

    // 6. Date validation: created_at must be convertible using JavaScript
    let finalCreatedAt = createdAt;
    const testDate = new Date(createdAt);
    if (!createdAt || isNaN(testDate.getTime())) {
      // Default to current date if it is invalid
      finalCreatedAt = new Date().toISOString();
    }

    // Push successfully parsed CRM record
    importedRecords.push({
      created_at: finalCreatedAt,
      name,
      email,
      country_code: countryCode,
      mobile_without_country_code: mobile,
      company: safeTrim(mapped.company),
      city: safeTrim(mapped.city),
      state: safeTrim(mapped.state),
      country: safeTrim(mapped.country),
      lead_owner: safeTrim(mapped.lead_owner),
      crm_status: crmStatus,
      crm_note: crmNote,
      data_source: dataDataSource,
      possession_time: safeTrim(mapped.possession_time),
      description: safeTrim(mapped.description)
    });
  });

  // Handle any input records that didn't get mapped by the AI at all (e.g. index mapping issue)
  const mappedIndices = new Set(mappedRecords.map(m => m ? m.raw_index : -1));
  rawRecords.forEach((rec, idx) => {
    if (!mappedIndices.has(idx)) {
      const rawEmail = Object.values(rec).find(val => typeof val === 'string' && val.includes('@'));
      const rawPhone = Object.values(rec).find(val => typeof val === 'string' && /^\+?[0-9\s-]{7,15}$/.test(val.trim()));
      
      if (!rawEmail && !rawPhone) {
        skippedRecords.push({
          raw_record: rec,
          reason: 'Missing both email and mobile number'
        });
      } else {
        skippedRecords.push({
          raw_record: rec,
          reason: 'Failed to extract data via AI mapping'
        });
      }
    }
  });

  return { importedRecords, skippedRecords };
}

/**
 * Controller for CSV Upload (Step 1 & 2 - Preview)
 */
export async function uploadCSV(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const { headers, rows } = await parseCSV(req.file.buffer);
    
    // Return all parsed data for frontend preview
    return res.status(200).json({
      filename: req.file.originalname,
      size: req.file.size,
      headers,
      totalRows: rows.length,
      previewRows: rows.slice(0, 100),
      allRows: rows
    });
  } catch (error) {
    console.error("CSV upload controller error:", error);
    return res.status(500).json({ error: 'Failed to parse CSV file: ' + error.message });
  }
}

/**
 * Controller to map a single batch of records with retries and post-validation (Step 3 & 4)
 */
export async function importBatch(req, res) {
  try {
    const { records, headers } = req.body;

    if (!records || !Array.isArray(records)) {
      return res.status(400).json({ error: 'Invalid payload: records array is required' });
    }

    const maxRetries = 3;
    let attempt = 0;
    let mappedRecords = [];
    let errorMsg = '';

    // Retry Loop for AI Processing
    while (attempt < maxRetries) {
      try {
        mappedRecords = await mapBatchToCRM(records, headers);
        break;
      } catch (err) {
        attempt++;
        errorMsg = err.message;
        console.warn(`Gemini batch import attempt ${attempt} failed: ${errorMsg}`);
        if (attempt < maxRetries) {
          const backoffTime = Math.pow(2, attempt) * 1000;
          await sleep(backoffTime);
        }
      }
    }

    if (mappedRecords.length === 0 && records.length > 0) {
      return res.status(502).json({ 
        error: `AI mapping failed after ${maxRetries} attempts. Error: ${errorMsg}` 
      });
    }

    const { importedRecords, skippedRecords } = processAndValidateMappedRecords(mappedRecords, records);

    return res.status(200).json({
      successCount: importedRecords.length,
      skippedCount: skippedRecords.length,
      importedRecords,
      skippedRecords
    });
  } catch (error) {
    console.error("Critical error in importBatch:", error);
    return res.status(500).json({ error: 'Internal Server Error: ' + error.message });
  }
}
