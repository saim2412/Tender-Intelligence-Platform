# TenderGuide

TenderGuide is a student project for reviewing government tender documents. It uses Next.js App Router, TypeScript, Tailwind CSS, Mongoose/MongoDB, and Google's `@google/genai` SDK.

## Run locally

1. Install Node.js 22 or newer.
2. In this project folder, run `npm install`.
3. Copy `.env.example` to `.env.local` and fill in the required values below.
4. Run `npm run dev` and open [http://localhost:3000](http://localhost:3000).
5. Use Overview to upload a document. Sign-in is optional.

## Environment values

- `MONGODB_URI`: MongoDB Atlas connection string. URL-encode special characters in the database password.
- `MONGODB_DB`: database name, such as `tenderguide`.
- `SESSION_SECRET`: random secret of at least 32 characters used to sign login sessions.
- `ADMIN_SETUP_KEY`: separate random value for optional first-admin registration.
- `GEMINI_API_KEY`: key from Google AI Studio. Keep it server-side in `.env.local` or Vercel environment settings; never put it in a client component or commit it.
- `GEMINI_MODEL`: optional model override. The default is `gemini-3.8-flash`.

After changing `.env.local`, restart `npm run dev`. The Gemini API key and MongoDB credentials are private. Gemini usage can have account quotas or charges, depending on Google's current plan. Do not upload confidential material unless you have permission to send it to the AI provider.

## How the tender workflow works

1. **Upload:** the browser posts a selected tender to a Next.js API route. The route checks the extension, file signature, and size before saving it in MongoDB.
2. **Read:** Gemini receives the original PDF, including scans and page layout. PDF.js also produces an optional local text preview. DOCX, text, RTF, and images use local text extraction or OCR.
3. **Analyze:** `src/lib/ai/tender-agent.ts` calls Gemini with a structured JSON schema. It extracts tender metadata, dynamically found eligibility/technical/financial requirements, required documents, a compliance matrix, and document-grounded risk notes. This service is modular so a different provider can be added later; no n8n or VPS is required.
4. **Review:** the user manually records whether their organization can meet each requirement and whether documents are present. Those choices are stored in MongoDB.
5. **Proposal comparison:** optionally upload a proposal PDF. Gemini compares the evidence in it with the tender's extracted requirements, reports likely missing evidence/documents, and gives an estimated readiness score.
6. **Report:** after manual review, download a text summary with metadata, requirements, compliance/risk results, proposal findings, and an explainable preliminary readiness estimate.

AI results can be incomplete or incorrect. “Not found” means the uploaded file did not show evidence, not that a document does not exist elsewhere. A qualified person must verify all results against the original tender and proposal. The readiness score is not a legal eligibility decision or an award prediction.

## File and deployment limits

Tender uploads and proposal PDFs currently support a 4 MB maximum each. Keeping the limit small is intentional: files are stored directly in a MongoDB document, which must stay below MongoDB's 16 MB document limit and work within serverless request limits. The app accepts PDF, DOCX, TXT, RTF, JPG/JPEG, and PNG tender files; proposal comparison currently accepts PDF.

## Deploy from GitHub

1. Connect your GitHub repository in the existing Vercel project's **Settings → Git**. Set the project's root to the folder containing `package.json` and confirm which branch is tracked by the **Production** environment.
2. Set `MONGODB_URI`, `MONGODB_DB`, and `GEMINI_API_KEY` for Production and any Preview environments that need the API. Use the MongoDB Atlas connection string. Compass can connect to a database running on your computer, but Vercel needs a remotely reachable database.
3. Commit and push source changes to the tracked branch. Vercel builds that commit and updates the production domain after the deployment succeeds. Use **Settings → Build** in the app to compare the deployed commit with your GitHub commit.

Keep `.env.local` and tender documents outside Git. `.env.example` lists the variable names without real credentials.

## Authentication

Sign-in is optional. Hosted guests use a browser cookie to keep their tenders separate. Earlier shared demo tenders stay in the local development workspace. Signed-in users use their account workspace. Registration stores bcrypt password hashes in MongoDB.

## Main folders

- `src/app/api/tenders`: protected upload, listing, extraction, review-update, deletion, and proposal-comparison APIs.
- `src/lib/ai`: Gemini analysis adapter and structured output definitions.
- `src/lib/mongoose.ts` and `src/models`: MongoDB connection and Mongoose schemas.
- `src/app/ui`: upload/review interface, tender library, and reports.
