# Video Editor API

The API requires Python 3.11 or newer. From the repository root, set up the backend in PowerShell:

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
```

Start the API:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

By default, data is stored outside the repository in `$HOME\.video-editor`. Set `VIDEO_EDITOR_DATA_DIR` before starting Uvicorn to use another local directory. The API allows the Vite origin `http://localhost:5173` by default; set `VIDEO_EDITOR_FRONTEND_ORIGIN` if the frontend uses a different origin.

The frontend defaults to `http://localhost:8000` for API requests. Set `VITE_API_BASE_URL` in `frontend/.env.local` to override it, for example:

```text
VITE_API_BASE_URL=http://127.0.0.1:8000
```

The API stores uploaded source files and metadata under `assets/<asset-id>/`, and project JSON under `projects/<project-id>.json`. Asset IDs in projects are stable references; projects list only assets used by clips. An asset referenced by a saved clip cannot be deleted. Video content supports HTTP byte-range requests for browser seeking.

Available operations:

- `GET /health` checks API availability.
- `POST /api/assets` uploads an image, video, or audio file.
- `GET /api/assets` lists media metadata.
- `GET /api/assets/{asset_id}/content` streams media and supports byte ranges.
- `DELETE /api/assets/{asset_id}` deletes an unused asset.
- `GET /api/projects` lists saved projects.
- `PUT /api/projects/{project_id}` validates and saves project JSON.
- `GET /api/projects/{project_id}` validates and opens a project.
- `DELETE /api/projects/{project_id}` deletes a saved project; its media assets are kept.

Run backend tests from `backend`:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

Run the frontend from a second terminal:

```powershell
Set-Location frontend
npm ci
npm run dev
```

Frontend tests and production type-check/build:

```powershell
npm test
npm run build
```
