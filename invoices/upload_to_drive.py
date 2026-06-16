"""
upload_to_drive.py
------------------
Upload a local file to Google Drive using the Drive v3 API.

Usage:
    python upload_to_drive.py --file /path/to/file.pdf
    python upload_to_drive.py --file report.csv --folder <FOLDER_ID> --convert
    python upload_to_drive.py --file large_video.mp4 --resumable

Prerequisites:
    pip install google-api-python-client google-auth-httplib2 google-auth-oauthlib

Authentication:
    1. Go to https://console.cloud.google.com/
    2. Enable the Google Drive API
    3. Create OAuth 2.0 credentials (Desktop App) and download as credentials.json
    4. Place credentials.json in the same directory as this script
"""

import argparse
import mimetypes
import os
import sys

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError
from googleapiclient.http import MediaFileUpload

# --- Configuration -----------------------------------------------------------

# Scopes required to upload files to Google Drive
SCOPES = ["https://www.googleapis.com/auth/drive.file"]

# Path to your OAuth 2.0 client credentials JSON file
CREDENTIALS_FILE = "credentials.json"

# Token cache so the user only has to authorize once
TOKEN_FILE = "token.json"

# Chunk size for resumable uploads (5 MB)
RESUMABLE_CHUNK_SIZE = 5 * 1024 * 1024

# MIME type used when we cannot detect the file's type
DEFAULT_MIME_TYPE = "application/octet-stream"

# Google Workspace MIME type mapping for automatic conversion
CONVERSION_MAP = {
    ".csv": "application/vnd.google-apps.spreadsheet",
    ".tsv": "application/vnd.google-apps.spreadsheet",
    ".xlsx": "application/vnd.google-apps.spreadsheet",
    ".xls": "application/vnd.google-apps.spreadsheet",
    ".docx": "application/vnd.google-apps.document",
    ".doc": "application/vnd.google-apps.document",
    ".pptx": "application/vnd.google-apps.presentation",
    ".ppt": "application/vnd.google-apps.presentation",
}


# --- Authentication ----------------------------------------------------------

def get_credentials() -> Credentials:
    """
    Load cached credentials from token.json, or run the OAuth flow to obtain
    new ones. Refreshes expired tokens automatically.
    """
    creds = None

    if os.path.exists(TOKEN_FILE):
        creds = Credentials.from_authorized_user_file(TOKEN_FILE, SCOPES)

    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            print("Refreshing expired access token ...")
            creds.refresh(Request())
        else:
            if not os.path.exists(CREDENTIALS_FILE):
                sys.exit(
                    f"[ERROR] '{CREDENTIALS_FILE}' not found.\n"
                    "Download your OAuth 2.0 credentials from the Google Cloud Console\n"
                    "and save them as 'credentials.json' in the same directory."
                )
            print("Starting OAuth 2.0 authorization flow ...")
            flow = InstalledAppFlow.from_client_secrets_file(CREDENTIALS_FILE, SCOPES)
            creds = flow.run_local_server(port=0)

        # Cache the token for next time
        with open(TOKEN_FILE, "w") as token_file:
            token_file.write(creds.to_json())
        print(f"Access token saved to '{TOKEN_FILE}'.")

    return creds


# --- Upload helpers ----------------------------------------------------------

def detect_mime_type(file_path: str) -> str:
    """Return the MIME type for a file based on its extension."""
    mime_type, _ = mimetypes.guess_type(file_path)
    return mime_type or DEFAULT_MIME_TYPE


def build_file_metadata(
    file_path: str,
    folder_id: str | None = None,
    convert: bool = False,
) -> dict:
    """Build the Drive file metadata dict."""
    metadata: dict = {"name": os.path.basename(file_path)}

    if folder_id:
        metadata["parents"] = [folder_id]

    if convert:
        ext = os.path.splitext(file_path)[1].lower()
        google_mime = CONVERSION_MAP.get(ext)
        if google_mime:
            metadata["mimeType"] = google_mime
            print(f"Converting to Google Workspace format: {google_mime}")
        else:
            print(f"[WARNING] No conversion mapping found for '{ext}'. Uploading as-is.")

    return metadata


# --- Upload methods ----------------------------------------------------------

def upload_simple(service, file_path: str, metadata: dict) -> dict:
    """
    Simple / multipart upload -- best for files <= 5 MB.
    Sends both metadata and file content in a single request.
    """
    print("Using multipart upload ...")
    mime_type = detect_mime_type(file_path)
    media = MediaFileUpload(file_path, mimetype=mime_type, resumable=False)

    response = (
        service.files()
        .create(body=metadata, media_body=media, fields="id, name, webViewLink")
        .execute()
    )
    return response


def upload_resumable(service, file_path: str, metadata: dict) -> dict:
    """
    Resumable upload -- recommended for files > 5 MB or unreliable networks.
    Streams the file in chunks and can be resumed if interrupted.
    """
    print("Using resumable upload ...")
    mime_type = detect_mime_type(file_path)
    media = MediaFileUpload(
        file_path,
        mimetype=mime_type,
        chunksize=RESUMABLE_CHUNK_SIZE,
        resumable=True,
    )

    request = service.files().create(
        body=metadata,
        media_body=media,
        fields="id, name, webViewLink",
    )

    response = None
    while response is None:
        status, response = request.next_chunk()
        if status:
            progress = int(status.progress() * 100)
            print(f"  Upload progress: {progress}%", end="\r")

    print()  # newline after progress output
    return response


# --- Main --------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(
        description="Upload a local file to Google Drive."
    )
    parser.add_argument(
        "--file",
        required=True,
        metavar="PATH",
        help="Path to the local file to upload.",
    )
    parser.add_argument(
        "--folder",
        metavar="FOLDER_ID",
        default=None,
        help="Google Drive folder ID to upload into (optional).",
    )
    parser.add_argument(
        "--convert",
        action="store_true",
        help="Convert compatible files (CSV, DOCX, etc.) to Google Workspace formats.",
    )
    parser.add_argument(
        "--resumable",
        action="store_true",
        help="Force resumable upload (auto-selected for files > 5 MB).",
    )
    args = parser.parse_args()

    # Validate the file path
    if not os.path.isfile(args.file):
        sys.exit(f"[ERROR] File not found: '{args.file}'")

    file_size_mb = os.path.getsize(args.file) / (1024 * 1024)
    print(f"File  : {args.file} ({file_size_mb:.2f} MB)")
    print(f"Folder: {args.folder or 'My Drive (root)'}")

    # Authenticate
    creds = get_credentials()

    try:
        service = build("drive", "v3", credentials=creds)
        metadata = build_file_metadata(args.file, args.folder, args.convert)

        # Choose upload strategy: resumable for files > 5 MB or if --resumable flag is set
        use_resumable = args.resumable or file_size_mb > 5
        if use_resumable:
            result = upload_resumable(service, args.file, metadata)
        else:
            result = upload_simple(service, args.file, metadata)

        print("\n[OK] Upload complete!")
        print(f"   File name : {result.get('name')}")
        print(f"   File ID   : {result.get('id')}")
        print(f"   View link : {result.get('webViewLink')}")

    except HttpError as error:
        sys.exit(f"[ERROR] Drive API error: {error}")


if __name__ == "__main__":
    main()
