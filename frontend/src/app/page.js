'use client';

import React, { useState, useEffect, useRef } from 'react';

const BATCH_SIZE = 15;
const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

export default function Home() {
  // Theme State
  const [theme, setTheme] = useState('dark');
  
  // Importer Steps: 1 (Upload), 2 (Preview), 3 (Importing), 4 (Results)
  const [step, setStep] = useState(1);
  
  // File & Raw CSV data
  const [file, setFile] = useState(null);
  const [csvData, setCsvData] = useState(null); // { filename, size, headers, totalRows, allRows }
  const [previewPage, setPreviewPage] = useState(1);
  const previewPageSize = 10;
  
  // Drag and drop state
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef(null);

  // Import Process State
  const [processing, setProcessing] = useState(false);
  const [currentBatchIndex, setCurrentBatchIndex] = useState(0);
  const [totalBatches, setTotalBatches] = useState(0);
  const [importedRecords, setImportedRecords] = useState([]);
  const [skippedRecords, setSkippedRecords] = useState([]);
  const [failedBatches, setFailedBatches] = useState([]);
  const [activeResultsTab, setActiveResultsTab] = useState('imported'); // 'imported' | 'skipped'
  const [resultsPage, setResultsPage] = useState(1);

  // Load and apply theme
  useEffect(() => {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    setTheme(savedTheme);
    document.documentElement.setAttribute('data-theme', savedTheme);
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    localStorage.setItem('theme', nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
  };

  // Drag and drop handlers
  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndProcessFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      validateAndProcessFile(e.target.files[0]);
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current.click();
  };

  // Verify and Upload file for Step 2 preview
  const validateAndProcessFile = async (selectedFile) => {
    if (!selectedFile.name.endsWith('.csv')) {
      alert("Only CSV files are allowed!");
      return;
    }
    if (selectedFile.size > 5 * 1024 * 1024) {
      alert("File size exceeds the 5MB limit.");
      return;
    }

    setFile(selectedFile);
    
    const formData = new FormData();
    formData.append('file', selectedFile);

    try {
      const response = await fetch(`${BACKEND_URL}/api/upload-csv`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.error || 'Failed to upload CSV file');
      }

      const data = await response.json();
      setCsvData(data);
      setPreviewPage(1);
      setStep(2); // Advance to preview
    } catch (err) {
      alert(err.message);
      setFile(null);
    }
  };

  // Triggered when clicking "Confirm Import" (Step 3)
  const startImport = async () => {
    if (!csvData || !csvData.allRows) return;
    
    setStep(3);
    setProcessing(true);
    setImportedRecords([]);
    setSkippedRecords([]);
    setFailedBatches([]);

    const rows = csvData.allRows;
    const headers = csvData.headers;
    const chunks = [];
    
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      chunks.push(rows.slice(i, i + BATCH_SIZE));
    }

    setTotalBatches(chunks.length);
    setCurrentBatchIndex(0);

    // Process chunks sequentially
    let localImported = [];
    let localSkipped = [];
    let localFailed = [];

    for (let idx = 0; idx < chunks.length; idx++) {
      setCurrentBatchIndex(idx);
      const batchRecords = chunks[idx];

      try {
        const response = await fetch(`${BACKEND_URL}/api/import-batch`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            records: batchRecords,
            headers
          })
        });

        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.error || `Batch ${idx + 1} mapping failed`);
        }

        const result = await response.json();
        localImported = [...localImported, ...result.importedRecords];
        localSkipped = [...localSkipped, ...result.skippedRecords];
        
        setImportedRecords([...localImported]);
        setSkippedRecords([...localSkipped]);
      } catch (error) {
        console.error(`Error processing batch ${idx + 1}:`, error);
        localFailed.push({
          batchIndex: idx,
          records: batchRecords,
          error: error.message
        });
        setFailedBatches([...localFailed]);
      }
    }

    setProcessing(false);
    setStep(4); // Show Results page
    setResultsPage(1);
  };

  // Retry logic for failed batches
  const retryFailed = async () => {
    setProcessing(true);
    const retryList = [...failedBatches];
    const headers = csvData.headers;
    
    let localImported = [...importedRecords];
    let localSkipped = [...skippedRecords];
    const remainingFailed = [];

    for (let i = 0; i < retryList.length; i++) {
      const failed = retryList[i];
      try {
        const response = await fetch(`${BACKEND_URL}/api/import-batch`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            records: failed.records,
            headers
          })
        });

        if (!response.ok) {
          throw new Error('Retry failed');
        }

        const result = await response.json();
        localImported = [...localImported, ...result.importedRecords];
        localSkipped = [...localSkipped, ...result.skippedRecords];
        
        setImportedRecords([...localImported]);
        setSkippedRecords([...localSkipped]);
      } catch (error) {
        remainingFailed.push(failed);
      }
    }

    setFailedBatches(remainingFailed);
    setProcessing(false);
  };

  // Reset to initial state
  const resetImporter = () => {
    setStep(1);
    setFile(null);
    setCsvData(null);
    setImportedRecords([]);
    setSkippedRecords([]);
    setFailedBatches([]);
    setProcessing(false);
  };

  // Download simple template helper
  const downloadTemplate = () => {
    const csvContent = "data:text/csv;charset=utf-8,created_at,name,email,country_code,mobile_without_country_code,company,city,state,country,lead_owner,crm_status,crm_note,data_source,possession_time,description\n2026-05-13 14:20:48,John Doe,john.doe@example.com,+91,9876543210,GrowEasy,Mumbai,Maharashtra,India,owner@groweasy.ai,GOOD_LEAD_FOLLOW_UP,Needs contact,leads_on_demand,,Property in Mumbai";
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "groweasy_crm_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Helper for rendering pagination
  const renderPagination = (totalItems, currentPage, pageSize, onPageChange) => {
    const totalPages = Math.ceil(totalItems / pageSize);
    if (totalPages <= 1) return null;

    return (
      <div className="pagination">
        <span style={{ fontSize: '0.85rem', color: 'hsl(var(--muted-raw))' }}>
          Page {currentPage} of {totalPages} (Total {totalItems} rows)
        </span>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button 
            className="btn btn-secondary" 
            style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem' }}
            disabled={currentPage === 1}
            onClick={() => onPageChange(currentPage - 1)}
          >
            Previous
          </button>
          <button 
            className="btn btn-secondary" 
            style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem' }}
            disabled={currentPage === totalPages}
            onClick={() => onPageChange(currentPage + 1)}
          >
            Next
          </button>
        </div>
      </div>
    );
  };

  // Raw preview rows slice
  const getPreviewRows = () => {
    if (!csvData || !csvData.allRows) return [];
    const start = (previewPage - 1) * previewPageSize;
    return csvData.allRows.slice(start, start + previewPageSize);
  };

  // Result records slice
  const getResultsRows = () => {
    const list = activeResultsTab === 'imported' ? importedRecords : skippedRecords;
    const start = (resultsPage - 1) * previewPageSize;
    return list.slice(start, start + previewPageSize);
  };

  const progressPercentage = totalBatches > 0 
    ? Math.round(((currentBatchIndex + (processing ? 0 : 1)) / totalBatches) * 100) 
    : 0;

  return (
    <>
      {/* GrowEasy Topbar */}
      <nav className="navbar">
        <div className="logo">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ color: 'hsl(var(--primary-raw))' }}>
            <path d="M12 2L2 22h20L12 2zm0 4l6.5 13H5.5L12 6z" fill="currentColor"/>
          </svg>
          GrowEasy
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button className="theme-toggle" onClick={toggleTheme} aria-label="Toggle Theme">
            {theme === 'dark' ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
            )}
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', borderLeft: '1px solid var(--glass-border)', paddingLeft: '1rem' }}>
            <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: 'hsl(var(--primary-raw))', color: 'white', display: 'flex', alignItems: 'center', justifyAll: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '0.85rem' }}>
              VK
            </div>
            <div style={{ display: 'none', flexDirection: 'column', mdDisplay: 'flex' }} className="user-details">
              <span style={{ fontSize: '0.85rem', fontWeight: '600' }}>VK Test</span>
              <span style={{ fontSize: '0.7rem', color: 'hsl(var(--muted-raw))' }}>OWNER</span>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Workspace Layout */}
      <div style={{ display: 'flex', flexGrow: 1, minHeight: 'calc(100vh - 73px)' }}>
        
        {/* Simulated Sidebar */}
        <aside style={{ width: '260px', background: 'var(--glass-bg)', borderRight: '1px solid var(--glass-border)', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div>
            <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'hsl(var(--muted-raw))', letterSpacing: '0.05em' }}>MAIN</span>
            <ul style={{ listStyle: 'none', marginTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <li>
                <a href="#" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 0.8rem', borderRadius: '8px', textDecoration: 'none', color: 'hsl(var(--fg-raw))', fontSize: '0.9rem', opacity: 0.7 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
                  Dashboard
                </a>
              </li>
              <li>
                <a href="#" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 0.8rem', borderRadius: '8px', textDecoration: 'none', color: 'hsl(var(--fg-raw))', fontSize: '0.9rem', opacity: 0.7 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                  Generate Leads
                </a>
              </li>
              <li>
                <a href="#" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 0.8rem', borderRadius: '8px', textDecoration: 'none', color: 'hsl(var(--fg-raw))', fontSize: '0.9rem', opacity: 0.7 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                  Manage Leads
                </a>
              </li>
            </ul>
          </div>

          <div>
            <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'hsl(var(--muted-raw))', letterSpacing: '0.05em' }}>CONTROL CENTER</span>
            <ul style={{ listStyle: 'none', marginTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <li>
                <a href="#" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 0.8rem', borderRadius: '8px', textDecoration: 'none', color: 'hsl(var(--fg-raw))', fontSize: '0.9rem', opacity: 0.7 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
                  Team Members
                </a>
              </li>
              <li>
                <a href="#" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 0.8rem', borderRadius: '8px', textDecoration: 'none', color: 'hsl(var(--fg-raw))', fontSize: '0.9rem', fontWeight: '600', background: 'rgba(var(--primary-raw), 0.1)', color: 'hsl(var(--primary-raw))' }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>
                  Lead Sources
                </a>
              </li>
              <li>
                <a href="#" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 0.8rem', borderRadius: '8px', textDecoration: 'none', color: 'hsl(var(--fg-raw))', fontSize: '0.9rem', opacity: 0.7 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
                  Ad Accounts
                </a>
              </li>
              <li>
                <a href="#" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.6rem 0.8rem', borderRadius: '8px', textDecoration: 'none', color: 'hsl(var(--fg-raw))', fontSize: '0.9rem', opacity: 0.7 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
                  WhatsApp Account
                </a>
              </li>
            </ul>
          </div>
        </aside>

        {/* Content Pane */}
        <main className="container">
          
          {/* Header Panel */}
          <div style={{ marginBottom: '2rem' }}>
            <h1 style={{ fontSize: '2.2rem', marginBottom: '0.25rem', fontFamily: 'var(--font-display)' }}>Lead Sources</h1>
            <p style={{ color: 'hsl(var(--muted-raw))', fontSize: '0.95rem' }}>Connect, manage, and control all your lead channels from one dashboard.</p>
          </div>

          {/* Stepper Wizard Indicator */}
          <div className="glass-panel" style={{ padding: '1.5rem' }}>
            <div className="stepper">
              <div className="stepper-line"></div>
              <div 
                className="stepper-progress" 
                style={{ width: step === 1 ? '0%' : step === 2 ? '33%' : step === 3 ? '66%' : '100%' }}
              ></div>
              
              <div className={`step-item ${step === 1 ? 'active' : step > 1 ? 'completed' : ''}`}>
                <div className="step-node">1</div>
                <div className="step-label">Upload CSV</div>
              </div>
              <div className={`step-item ${step === 2 ? 'active' : step > 2 ? 'completed' : ''}`}>
                <div className="step-node">2</div>
                <div className="step-label">Preview Rows</div>
              </div>
              <div className={`step-item ${step === 3 ? 'active' : step > 3 ? 'completed' : ''}`}>
                <div className="step-node">3</div>
                <div className="step-label">AI Processing</div>
              </div>
              <div className={`step-item ${step === 4 ? 'completed' : ''}`}>
                <div className="step-node">4</div>
                <div className="step-label">Result</div>
              </div>
            </div>
          </div>

          {/* Wizard Content Panels */}

          {/* STEP 1: UPLOAD */}
          {step === 1 && (
            <div className="glass-panel">
              <h2 style={{ fontSize: '1.5rem', marginBottom: '1.5rem' }}>Import Leads via CSV</h2>
              
              <div 
                className={`dropzone ${dragActive ? 'drag-active' : ''}`}
                onDragEnter={handleDrag}
                onDragOver={handleDrag}
                onDragLeave={handleDrag}
                onDrop={handleDrop}
                onClick={triggerFileInput}
              >
                <input 
                  ref={fileInputRef}
                  type="file" 
                  style={{ display: 'none' }} 
                  accept=".csv"
                  onChange={handleFileChange}
                />
                <div className="dropzone-icon">
                  <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                </div>
                <div>
                  <h3 style={{ fontSize: '1.2rem', marginBottom: '0.25rem' }}>Drop your CSV file here</h3>
                  <p style={{ color: 'hsl(var(--muted-raw))', fontSize: '0.85rem' }}>or click to browse from files</p>
                </div>
                <div style={{ marginTop: '0.5rem' }}>
                  <span className="badge badge-primary">Supported file: .csv (max 5MB)</span>
                </div>
                <p style={{ fontSize: '0.75rem', color: 'hsl(var(--muted-raw))', maxWidth: '400px' }}>
                  Required CRM mappings: created_at, name, email, country_code, mobile_without_country_code, company, crm_status, data_source, description, etc.
                </p>
              </div>

              <div style={{ marginTop: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <button className="btn btn-secondary" onClick={downloadTemplate}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                  Download Sample CSV Template
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: PREVIEW */}
          {step === 2 && csvData && (
            <div className="glass-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <div>
                  <h2 style={{ fontSize: '1.5rem', marginBottom: '0.25rem' }}>Raw CSV Preview</h2>
                  <p style={{ color: 'hsl(var(--muted-raw))', fontSize: '0.85rem' }}>
                    Uploaded: <strong>{file?.name}</strong> ({Math.round(file?.size / 1024)} KB)
                  </p>
                </div>
                <span className="badge badge-primary" style={{ padding: '0.5rem 1rem', fontSize: '0.9rem' }}>
                  Total Rows: {csvData.totalRows}
                </span>
              </div>

              {/* Table preview (first 100 rows paginated) */}
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      {csvData.headers.map((header, idx) => (
                        <th key={idx}>{header}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {getPreviewRows().map((row, rowIdx) => (
                      <tr key={rowIdx}>
                        {csvData.headers.map((header, colIdx) => (
                          <td key={colIdx} title={row[header] || ''}>
                            {row[header] || <span style={{ color: 'hsl(var(--muted-raw))', fontStyle: 'italic' }}>empty</span>}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {renderPagination(csvData.allRows.length, previewPage, previewPageSize, setPreviewPage)}

              <div style={{ marginTop: '2rem', display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
                <button className="btn btn-secondary" onClick={resetImporter}>
                  Cancel
                </button>
                <button className="btn btn-primary" onClick={startImport}>
                  Confirm & Map Leads via AI
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6"/><line x1="5" y1="12" x2="15" y2="12"/></svg>
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: PROCESSING */}
          {step === 3 && (
            <div className="glass-panel" style={{ textAlign: 'center', padding: '3rem 2rem' }}>
              <div className="dropzone-icon" style={{ animation: 'float 2s ease-in-out infinite', display: 'inline-block', marginBottom: '1.5rem' }}>
                <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ color: 'hsl(var(--primary-raw))' }}><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h2M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/></svg>
              </div>
              <h2 style={{ fontSize: '1.8rem', marginBottom: '0.5rem' }}>AI Mapping in Progress</h2>
              <p style={{ color: 'hsl(var(--muted-raw))', marginBottom: '2rem' }}>
                Gemini is mapping and clean-validating your custom CSV fields into standard CRM leads...
              </p>

              <div style={{ maxWidth: '500px', margin: '0 auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem', marginBottom: '0.5rem' }}>
                  <span>Batch {currentBatchIndex + 1} of {totalBatches}</span>
                  <span>{progressPercentage}% Completed</span>
                </div>
                <div className="progress-bar-container">
                  <div className="progress-bar-fill" style={{ width: `${progressPercentage}%` }}></div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'center', gap: '2rem', marginTop: '1.5rem', fontSize: '0.9rem' }}>
                  <div>
                    <span style={{ color: 'hsl(var(--success-raw))', fontWeight: 'bold' }}>{importedRecords.length}</span> Mapped
                  </div>
                  <div>
                    <span style={{ color: 'hsl(var(--warning-raw))', fontWeight: 'bold' }}>{skippedRecords.length}</span> Skipped
                  </div>
                  {failedBatches.length > 0 && (
                    <div>
                      <span style={{ color: 'hsl(var(--danger-raw))', fontWeight: 'bold' }}>{failedBatches.length}</span> Failed
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: RESULTS */}
          {step === 4 && (
            <div>
              {/* Summary Cards */}
              <div className="stats-card-grid">
                <div className="stats-card total">
                  <span style={{ fontSize: '0.85rem', fontWeight: '600' }}>Total Checked</span>
                  <span className="stats-card-value">{importedRecords.length + skippedRecords.length}</span>
                </div>
                <div className="stats-card success">
                  <span style={{ fontSize: '0.85rem', fontWeight: '600' }}>Successfully Imported</span>
                  <span className="stats-card-value">{importedRecords.length}</span>
                </div>
                <div className="stats-card skipped">
                  <span style={{ fontSize: '0.85rem', fontWeight: '600' }}>Skipped Records</span>
                  <span className="stats-card-value">{skippedRecords.length}</span>
                </div>
              </div>

              {/* Retry failures block */}
              {failedBatches.length > 0 && (
                <div className="glass-panel" style={{ borderLeft: '4px solid hsl(var(--danger-raw))', background: 'rgba(var(--danger-raw), 0.03)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 style={{ color: 'hsl(var(--danger-raw))', marginBottom: '0.25rem' }}>{failedBatches.length} batches failed to import</h3>
                    <p style={{ fontSize: '0.85rem', color: 'hsl(var(--muted-raw))' }}>
                      This usually happens due to rate limits or intermittent API network issues.
                    </p>
                  </div>
                  <button className="btn btn-primary" style={{ background: 'hsl(var(--danger-raw))' }} onClick={retryFailed} disabled={processing}>
                    {processing ? 'Retrying...' : 'Retry Failed Batches'}
                  </button>
                </div>
              )}

              {/* Tabs for Results View */}
              <div className="glass-panel">
                <div className="tabs-header">
                  <button 
                    className={`tab-btn ${activeResultsTab === 'imported' ? 'active' : ''}`}
                    onClick={() => { setActiveResultsTab('imported'); setResultsPage(1); }}
                  >
                    Successfully Imported ({importedRecords.length})
                  </button>
                  <button 
                    className={`tab-btn ${activeResultsTab === 'skipped' ? 'active' : ''}`}
                    onClick={() => { setActiveResultsTab('skipped'); setResultsPage(1); }}
                  >
                    Skipped ({skippedRecords.length})
                  </button>
                </div>

                {/* Table View */}
                {activeResultsTab === 'imported' ? (
                  importedRecords.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '3rem', color: 'hsl(var(--muted-raw))' }}>
                      No records successfully imported.
                    </div>
                  ) : (
                    <div className="table-container">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Created At</th>
                            <th>Name</th>
                            <th>Email</th>
                            <th>Phone</th>
                            <th>Company</th>
                            <th>City / State / Country</th>
                            <th>CRM Status</th>
                            <th>Data Source</th>
                            <th>Notes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {getResultsRows().map((row, idx) => (
                            <tr key={idx}>
                              <td>{new Date(row.created_at).toLocaleDateString()}</td>
                              <td style={{ fontWeight: '600' }}>{row.name || '-'}</td>
                              <td>{row.email || '-'}</td>
                              <td>{row.country_code ? `${row.country_code} ${row.mobile_without_country_code}` : (row.mobile_without_country_code || '-')}</td>
                              <td>{row.company || '-'}</td>
                              <td>{[row.city, row.state, row.country].filter(Boolean).join(', ') || '-'}</td>
                              <td>
                                <span className={`badge ${
                                  row.crm_status === 'SALE_DONE' ? 'badge-success' : 
                                  row.crm_status === 'GOOD_LEAD_FOLLOW_UP' ? 'badge-primary' : 
                                  row.crm_status === 'DID_NOT_CONNECT' ? 'badge-warning' : 'badge-danger'
                                }`}>
                                  {row.crm_status}
                                </span>
                              </td>
                              <td>
                                {row.data_source ? <span className="badge badge-secondary">{row.data_source}</span> : <span style={{ color: 'hsl(var(--muted-raw))', fontStyle: 'italic' }}>none</span>}
                              </td>
                              <td style={{ maxWidth: '200px' }} title={row.crm_note || ''}>
                                {row.crm_note || '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : (
                  skippedRecords.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '3rem', color: 'hsl(var(--muted-raw))' }}>
                      No records were skipped.
                    </div>
                  ) : (
                    <div className="table-container">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Reason</th>
                            <th>Raw Record Data</th>
                          </tr>
                        </thead>
                        <tbody>
                          {getResultsRows().map((row, idx) => (
                            <tr key={idx}>
                              <td>
                                <span className="badge badge-danger" style={{ fontSize: '0.85rem' }}>
                                  {row.reason}
                                </span>
                              </td>
                              <td style={{ whiteSpace: 'normal', fontFamily: 'monospace', fontSize: '0.8rem' }}>
                                {JSON.stringify(row.raw_record)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                )}

                {renderPagination(
                  activeResultsTab === 'imported' ? importedRecords.length : skippedRecords.length,
                  resultsPage,
                  previewPageSize,
                  setResultsPage
                )}

                <div style={{ marginTop: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <button className="btn btn-secondary" onClick={resetImporter}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6"/><polyline points="8 18 2 12 8 6"/></svg>
                    Import Another File
                  </button>
                </div>
              </div>
            </div>
          )}

        </main>
      </div>

      {/* Footer */}
      <footer className="footer">
        © 2026 GrowEasy AI Importer Portal. All rights reserved.
      </footer>
    </>
  );
}
