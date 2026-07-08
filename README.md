# GrowEasy AI-Powered CSV Importer

An AI-powered lead importer that extracts, cleans, and structures CRM leads from arbitrary CSV files using Gemini AI. 

## Features
- **Arbitrary CSV Formats**: Users can upload CSV exports from Facebook, Google Ads, Real Estate CRMs, or manual spreadsheets.
- **Glassmorphic Theme**: A premium UI with active states, hover effects, CSS variables, and a persistent dark mode toggle.
- **Interactive Previews**: High-performance paginated table with horizontal/vertical scrolling and sticky headers.
- **Client-Driven Batch Processing**: Splits CSVs into batches of 15 records, showing live progress bars and batch statistics.
- **Robust Exception Handling & Retries**: Supports re-running only failed batches directly from the UI.
- **Validation Rules**:
  - **Skip criteria**: If a row contains neither email nor phone number, it is automatically skipped.
  - **Multiple fields**: First email and mobile number are extracted; subsequent ones are cleanly appended to `crm_note`.
  - **Type enforcement**: Automatically maps status and data source to strict enums, defaulting or omitting invalid ones. Standardizes lead creation date-times.

---

## Project Structure
```
ai-csv-importer/
├── backend/
│   ├── src/
│   │   ├── controllers/
│   │   │   └── importController.js  # CSV parsing, batch controller & validation rules
│   │   ├── services/
│   │   │   └── geminiService.js     # Gemini API structured mapping configuration
│   │   └── index.js                 # Express server & CORS configuration
│   ├── test_validation.js           # Native JS ESM unit tests
│   ├── .env.example
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── globals.css          # Styled design system
│   │   │   ├── layout.js            # Standard structure and FOUC prevention script
│   │   │   └── page.js              # State stepper and UI views
│   └── Dockerfile
├── docker-compose.yml               # Multi-container orchestration
└── README.md
```

---

## Setup & Running Guide

### Option 1: Running with Docker Compose (Recommended)
This is the easiest way to launch the entire ecosystem. Ensure you have Docker installed and running.

1. Navigate to the root directory `ai-csv-importer`.
2. Start the services:
   ```bash
   docker-compose up --build
   ```
3. The frontend will be available at **`http://localhost:3000`** and the backend at **`http://localhost:5000`**.

*Note: The `docker-compose.yml` is configured to automatically pick up `GEMINI_API_KEY` from your environment. You can also specify it in the compose file.*

---

### Option 2: Running Locally (Manual Development)

#### 1. Start the Backend
1. Go to the `backend` folder:
   ```bash
   cd backend
   ```
2. Create your `.env` file (or copy from `.env.example`) and add your Gemini key:
   ```env
   PORT=5000
   GEMINI_API_KEY=your_gemini_api_key_here
   ```
3. Install dependencies and start:
   ```bash
   npm install
   npm run dev
   ```

To run the backend unit tests:
```bash
node test_validation.js
```

#### 2. Start the Frontend
1. Go to the `frontend` folder:
   ```bash
   cd ../frontend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the Next.js development server:
   ```bash
   npm run dev
   ```
4. Access the portal at **`http://localhost:3000`**.

---

## Tech Stack
- **Frontend**: Next.js 15, Vanilla CSS Modules
- **Backend**: Express, Multer, CSV-Parser, dotenv
- **AI**: Gemini 2.5 Flash SDK (`@google/genai`)
- **Containerization**: Docker, Docker Compose
