/**
 * Franchise-level Google Drive helper
 * - Reads drive credentials + root folder from the franchises row
 * - Ensures a per-project subfolder exists
 * - Uploads documents into it
 * Falls back gracefully (returns null) when Drive is not configured —
 * callers then store the file locally.
 */

import { pool } from './db';
import axios from 'axios';
import { Readable } from 'stream';

export interface FranchiseDrive {
  accessToken: string;
  rootFolderId: string;
}

// ── Resolve the franchisor's Drive credentials ────────────────────────────────
export async function getFranchiseDrive(franchiseId: string): Promise<FranchiseDrive | null> {
  const r = await pool.query(
    `SELECT drive_folder_id, drive_auth FROM franchises WHERE id = $1`,
    [franchiseId]
  );
  const row = r.rows[0];
  if (!row?.drive_auth || !row?.drive_folder_id) return null;

  const auth: any = typeof row.drive_auth === 'string'
    ? JSON.parse(row.drive_auth)
    : row.drive_auth;

  try {
    if (auth.type === 'service_account' && auth.private_key) {
      const { JWT } = await import('google-auth-library');
      const jwtClient = new JWT({
        key: auth.private_key.replace(/\\n/g, '\n'),
        email: auth.client_email,
        scopes: ['https://www.googleapis.com/auth/drive'],
      });
      const { access_token } = await jwtClient.authorize();
      return { accessToken: access_token as string, rootFolderId: row.drive_folder_id };
    }
    if (auth.type === 'oauth' && auth.refresh_token) {
      const tok = await axios.post('https://oauth2.googleapis.com/token', null, {
        params: {
          client_id: auth.client_id,
          client_secret: auth.client_secret,
          refresh_token: auth.refresh_token,
          grant_type: 'refresh_token',
        },
      });
      return { accessToken: tok.data.access_token, rootFolderId: row.drive_folder_id };
    }
  } catch (err) {
    console.error('[franchiseDrive] auth failed:', (err as any).message);
    return null;
  }
  return null;
}

// ── Ensure a subfolder exists under the franchise root ─────────────────────────
async function ensureFolder(drive: FranchiseDrive, name: string, parentId: string): Promise<string> {
  // Look for an existing folder with this name under the parent
  const q = encodeURIComponent(`name = '${name.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.folder' and '${parentId}' in parents and trashed = false`);
  const list = await axios.get(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${drive.accessToken}` } }
  );
  if (list.data.files?.length > 0) return list.data.files[0].id;

  const created = await axios.post(
    'https://www.googleapis.com/drive/v3/files',
    { name, mimeType: 'application/vnd.google-apps.folder', parents: [parentId] },
    { headers: { Authorization: `Bearer ${drive.accessToken}`, 'Content-Type': 'application/json' } }
  );
  return created.data.id;
}

// ── Ensure a subfolder exists under a given parent (exported) ─────────────────
export async function ensureSubfolder(drive: FranchiseDrive, parentId: string, name: string): Promise<string> {
  return ensureFolder(drive, name, parentId);
}

// ── Get (or create) the project document folder ────────────────────────────────
// Structure: <franchise root>/<project name>/<subfolder>
export async function ensureProjectDocFolder(
  drive: FranchiseDrive,
  projectName: string,
  subfolder?: string
): Promise<string | null> {
  try {
    let folderId = await ensureFolder(drive, projectName, drive.rootFolderId);
    if (subfolder) folderId = await ensureFolder(drive, subfolder, folderId);
    return folderId;
  } catch (err) {
    console.error('[franchiseDrive] folder creation failed:', (err as any).message);
    return null;
  }
}

// ── Upload a file buffer to a Drive folder ──────────────────────────────────────
export async function uploadToFranchiseDrive(
  drive: FranchiseDrive,
  folderId: string,
  fileName: string,
  mimeType: string,
  buffer: Buffer
): Promise<{ driveFileId: string; webViewLink: string } | null> {
  try {
    const meta = await axios.post(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
      {
        resource: { name: fileName, parents: [folderId] },
        media: { mimeType },
        // multipart via FormData
      },
      { headers: { Authorization: `Bearer ${drive.accessToken}` } }
    ).catch(async () => {
      // Fallback: simple media upload then move
      const up = await axios.post(
        `https://www.googleapis.com/upload/drive/v3/files?uploadType=media&fields=id`,
        buffer,
        { headers: { Authorization: `Bearer ${drive.accessToken}`, 'Content-Type': mimeType } }
      );
      await axios.patch(
        `https://www.googleapis.com/drive/v3/files/${up.data.id}`,
        { name: fileName, addParents: folderId },
        { headers: { Authorization: `Bearer ${drive.accessToken}`, 'Content-Type': 'application/json' } }
      );
      return { data: { id: up.data.id, webViewLink: `https://drive.google.com/file/d/${up.data.id}/view` } };
    });
    return { driveFileId: meta.data.id, webViewLink: meta.data.webViewLink };
  } catch (err) {
    console.error('[franchiseDrive] upload failed:', (err as any).message);
    return null;
  }
}

// ── Get a short-lived download/preview URL for a stored file ───────────────────
export async function getDriveDownloadUrl(
  drive: FranchiseDrive,
  fileId: string
): Promise<string | null> {
  try {
    const r = await axios.get(
      `https://www.googleapis.com/drive/v3/files/${fileId}?fields=webContentLink`,
      { headers: { Authorization: `Bearer ${drive.accessToken}` } }
    );
    return r.data.webContentLink || null;
  } catch {
    return null;
  }
}
