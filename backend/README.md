# Video Editor API

The API requires Python 3.11 or newer. From the repository root, set up the backend in PowerShell:

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
```

Exporting video, importing animated GIF and WebP files, and drawing waveforms also need [FFmpeg](https://ffmpeg.org/) 6 or newer (`ffmpeg` and `ffprobe`) on `PATH`. On Windows:

```powershell
winget install Gyan.FFmpeg
```

Open a new terminal afterwards. If FFmpeg is somewhere else, set `VIDEO_EDITOR_FFMPEG` and `VIDEO_EDITOR_FFPROBE` to the full paths of the two programs.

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
- `GET /api/assets/{asset_id}/usage` lists the saved projects that use an asset.
- `GET /api/assets/{asset_id}/waveform` returns one byte with the peak level for every 1/100 s of sound.
- `POST /api/fonts`, `GET /api/fonts`, and `GET /api/fonts/{font_id}/content` store the fonts people upload.
- `POST /api/renders` starts exporting a project to MP4; exports run one at a time.
- `GET /api/renders/{render_id}` reports the status and progress of an export.
- `GET /api/renders/{render_id}/file` downloads a finished export. Files are kept under `renders/` for a day or until the server restarts.
- `DELETE /api/renders/{render_id}` cancels an export.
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
