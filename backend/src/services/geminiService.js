import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config({ override: true });

// Initialize the Gemini client. If GEMINI_API_KEY is not in process.env, it will fail, 
// so we ensure it's loaded. We use the key from process.env.
const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.warn("WARNING: GEMINI_API_KEY environment variable is not defined!");
}

const ai = new GoogleGenAI({ apiKey });

const crmSchema = {
  type: 'OBJECT',
  properties: {
    records: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          raw_index: { 
            type: 'INTEGER', 
            description: 'The 0-based index of this record in the input list. Crucial for matching.' 
          },
          created_at: { 
            type: 'STRING', 
            description: 'Standard ISO 8601 or JavaScript-parsable date string. Map from any creation date, signup date, timestamp, or similar field. Default to current date if missing or invalid.' 
          },
          name: { 
            type: 'STRING', 
            description: 'Full name. Combine First Name and Last Name if they are split into separate columns.' 
          },
          email: { 
            type: 'STRING', 
            description: 'Primary email address. If multiple emails exist, capture only the first email.' 
          },
          emails_extra: { 
            type: 'ARRAY', 
            items: { type: 'STRING' }, 
            description: 'All other emails found in this record (except the first one).' 
          },
          country_code: { 
            type: 'STRING', 
            description: 'Country dial code (e.g., +91, +1). If not explicitly split, extract from the phone field.' 
          },
          mobile_without_country_code: { 
            type: 'STRING', 
            description: 'Mobile/phone number without the country code or dial code.' 
          },
          mobiles_extra: { 
            type: 'ARRAY', 
            items: { type: 'STRING' }, 
            description: 'All other phone numbers found in this record (except the first one).' 
          },
          company: { 
            type: 'STRING', 
            description: 'Company/organization name.' 
          },
          city: { 
            type: 'STRING', 
            description: 'City name.' 
          },
          state: { 
            type: 'STRING', 
            description: 'State/region name.' 
          },
          country: { 
            type: 'STRING', 
            description: 'Country name.' 
          },
          lead_owner: { 
            type: 'STRING', 
            description: 'Lead owner name or email.' 
          },
          crm_status: { 
            type: 'STRING', 
            enum: ['GOOD_LEAD_FOLLOW_UP', 'DID_NOT_CONNECT', 'BAD_LEAD', 'SALE_DONE'],
            description: 'Map to the closest matching status from: GOOD_LEAD_FOLLOW_UP, DID_NOT_CONNECT, BAD_LEAD, SALE_DONE. Must strictly match one of these.' 
          },
          crm_note: { 
            type: 'STRING', 
            description: 'Remarks, follow-up notes, additional comments, or any general details that do not fit standard fields.' 
          },
          data_source: { 
            type: 'STRING', 
            enum: ['leads_on_demand', 'meridian_tower', 'eden_park', 'varah_swamy', 'sarjapur_plots'],
            description: 'Map to closest source from: leads_on_demand, meridian_tower, eden_park, varah_swamy, sarjapur_plots. If none match confidently, omit this field.' 
          },
          possession_time: { 
            type: 'STRING', 
            description: 'Property possession time or timeline.' 
          },
          description: { 
            type: 'STRING', 
            description: 'Additional description.' 
          }
        },
        required: ['raw_index']
      }
    }
  }
};

/**
 * Maps a batch of raw records to standard CRM records using Gemini.
 * @param {Array} records - Array of raw record objects (parsed from CSV).
 * @param {Array} headers - Array of header strings.
 * @returns {Promise<Array>} - The mapped CRM records.
 */
export async function mapBatchToCRM(records, headers) {
  const prompt = `
You are an expert AI data importer. Your task is to intelligently parse and map arbitrary CSV data rows into standard CRM lead records.
Below is the list of CSV header columns and a batch of raw CSV rows.

CSV Headers:
${JSON.stringify(headers, null, 2)}

Raw CSV Rows (as JSON objects):
${JSON.stringify(records, null, 2)}

Mapping Instructions:
1. "raw_index": Must match the 0-based index of the record in the input list.
2. "created_at": Look for columns like "created_at", "date", "timestamp", "date created", etc. Extract or parse the value. Ensure it is a valid date format.
3. "name": Look for columns like "name", "full name", "lead name", "first name", "last name", etc. Combine first/last names if needed.
4. "email": Find the primary email. Look for "email", "mail", "email address", etc. If multiple emails exist in the row, use the first email here, and list all other emails in "emails_extra".
5. "country_code" & "mobile_without_country_code": Look for phone, mobile, contact, phone number, etc. Extract country dial code (like +91, +1) and the number. Put any extra phone numbers in "mobiles_extra".
6. "crm_status": Map to one of the strict values: "GOOD_LEAD_FOLLOW_UP", "DID_NOT_CONNECT", "BAD_LEAD", "SALE_DONE". If the row mentions a status, match it to the closest enum. If not present, default to "GOOD_LEAD_FOLLOW_UP" or similar depending on context.
7. "data_source": Map strictly to: "leads_on_demand", "meridian_tower", "eden_park", "varah_swamy", "sarjapur_plots". If none matches confidently, omit this field.
8. Keep descriptions, comments, and other unmatched fields for populating "crm_note" or "description".

Extract as many fields as possible. Return a structured JSON containing a "records" array.
`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: crmSchema,
        temperature: 0.1, // Low temperature for high accuracy mapping
      }
    });

    const parsedResponse = JSON.parse(response.text);
    return parsedResponse.records || [];
  } catch (error) {
    console.error("Gemini batch mapping error:", error);
    throw error;
  }
}
