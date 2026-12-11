# Nigerian Bank Codes & Logos

Search bank names or codes in the app. Logos display at 64 × 64 pixels; selecting
a bank code opens its matching full-size Cloudinary image.

## API

- `GET /api/banks` returns all bank records.
- `GET /api/banks/{code}` redirects to that bank's 64 × 64 Cloudinary logo image.
- `GET /api/logo/{slugOrCode}` redirects to that bank's 64 × 64 Cloudinary logo image.

## Cloudinary logo links

Each bank's `cloudinary_public_id` matches its `slug`. `cloudinary_url` opens the
original image, while `logo_url` applies a 64 × 64 Cloudinary transformation for
the directory preview. The imported assets are already in the `bnmz88l1` cloud;
the app links to them directly and does not upload them again.

## Run locally

Run `node serve.js` and open <http://127.0.0.1:8000/>.

## Deploying on Vercel

1. Push this folder to a GitHub repository. Include `index.html`, `banks.json`,
   `banks.csv`, the `api` folder, and `vercel.json`.
2. In Vercel, choose **Add New Project** and import the repository.
3. Set the project root to the folder containing `vercel.json`, choose **Other**
   as the framework preset, and leave the build command empty.
4. Deploy. The root URL will open the bank directory app.
