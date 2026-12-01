import { Platform } from 'react-native';
import { getAccessToken, pegaFetch } from './pegaClient';

const DX_V2 = '/api/application/v2';
export const PHOTO_APP_2_CASE_TYPE_ID = 'MyOrg-TravelBo-Work-PhotoApp2';

export interface UploadAttachmentResult {
  id: string;
  name: string;
  raw: any;
}

export interface SubmissionPhotoInput {
  uri: string;
  name: string;
  type?: string;
}

function decodeJwtPayload(token: string | null): Record<string, any> | null {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');

    const jsonStr =
      typeof atob === 'function'
        ? decodeURIComponent(
            atob(padded)
              .split('')
              .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
              .join('')
          )
        : null;

    return jsonStr ? JSON.parse(jsonStr) : null;
  } catch {
    return null;
  }
}

export interface SubmissionHistoryOptions {
  pageSize?: number;
  pageNumber?: number;
  /** Current signed-in user ID / operator ID / email, e.g. "debabrata_hui@bluerose-tech.com" */
  currentUser?: string;
  /** Property name on D_HistoryList that stores the creator (default: "pxCreateOperator") */
  creatorField?: string;
}

function getRowCreator(row: Record<string, any>, creatorField = 'pxCreateOperator'): string {
  const candidates = [
    row?.[creatorField],
    row?.pxCreateOperator,
    row?.pyCreateOperator,
    row?.CreatedBy,
    row?.OperatorId,
    row?.operatorId,
  ];
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim().toLowerCase();
    }
  }
  return '';
}
/**
 * 1. GET - Submission History List (cases for current user)
 */
export async function getSubmissionHistoryCases(
  pageSizeOrOptions: number | SubmissionHistoryOptions = 10,
  pageNumberArg = 1
): Promise<any[]> {
  const options: SubmissionHistoryOptions =
    typeof pageSizeOrOptions === 'object' && pageSizeOrOptions !== null
      ? pageSizeOrOptions
      : { pageSize: pageSizeOrOptions, pageNumber: pageNumberArg };

  const pageSize = options.pageSize ?? 50;
  const pageNumber = options.pageNumber ?? 1;
  const currentUser = options.currentUser?.trim() ?? '';
  const creatorField = options.creatorField ?? 'pxCreateOperator';

  // If a user identity is required and missing, fail closed rather than exposing all users' records
  if (options.currentUser !== undefined && !currentUser) {
    return [];
  }

  const requestBody: Record<string, any> = {
    paging: {
      pageNumber,
      pageSize,
    },
  };

  // Ask Pega DX v2 data_views to filter by creator when currentUser is provided
  if (currentUser) {
    requestBody.query = {
      filter: {
        field: creatorField,
        operator: 'EQ',
        value: currentUser,
      },
    };
  }

  const res = await pegaFetch(`${DX_V2}/data_views/D_HistoryList`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(requestBody),
  });

  if (!res.ok) {
    throw new Error(`Failed to load submission history (${res.status}): ${await res.text()}`);
  }

  const json = await res.json();
  const rows: any[] = Array.isArray(json?.data)
    ? json.data
    : Array.isArray(json?.pxResults)
      ? json.pxResults
      : [];

  if (!currentUser) {
    return rows;
  }

  const normalizedUser = currentUser.toLowerCase();

  // Defensive client-side filter: only keep rows that match the current user
  return rows.filter((row) => {
    const rowCreator = getRowCreator(row, creatorField);
    return rowCreator === normalizedUser;
  });
}
/**
 * 2. GET - Individual Submission (case details + attachments)
 */
export async function getIndividualSubmission(caseId: string): Promise<{
  caseDetails: any;
  attachments: any[];
}> {
  const encodedId = encodeURIComponent(caseId);

  const [caseRes, attRes] = await Promise.all([
    pegaFetch(`${DX_V2}/cases/${encodedId}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }),
    pegaFetch(`${DX_V2}/cases/${encodedId}/attachments`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    }),
  ]);

  if (!caseRes.ok) {
    throw new Error(`Failed to fetch case ${caseId} (${caseRes.status}): ${await caseRes.text()}`);
  }

  const caseDetails = await caseRes.json();
  const attData = attRes.ok ? await attRes.json() : { attachments: [] };
  const attachments = Array.isArray(attData?.attachments)
    ? attData.attachments
    : Array.isArray(attData)
    ? attData
    : [];

  return { caseDetails, attachments };
}

/**
 * 3. GET - User Profile (OAuth Userinfo endpoint with JWT fallback)
 */
export async function getUserProfile(responseType = 'json'): Promise<any> {
  try {
    const res = await pegaFetch(`/PRRestService/oauthclients/v1/userinfo/${responseType}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      return res.json();
    }
  } catch {
    // Fall back to JWT payload claims
  }

  const token = await getAccessToken();
  const claims = decodeJwtPayload(token);
  if (claims) {
    return {
      sub: claims.sub,
      email: claims.sub,
      app_name: claims.app_name,
      operator_access: claims.operator_access,
      ...claims,
    };
  }

  throw new Error('Failed to fetch profile from Pega.');
}

/**
 * Helper: Upload binary/URI photo to Pega temp attachment staging
 */
export async function uploadAttachmentFile(file: {
  uri: string;
  name: string;
  type: string;
}): Promise<UploadAttachmentResult> {
  const mimeType = file.type || 'image/png';
  const fileName = file.name || `photo_${Date.now()}.png`;
  const formData = new FormData();

  if (Platform.OS === 'web') {
    const resp = await fetch(file.uri);
    const blob = await resp.blob();
    const typedBlob = blob.type ? blob : new Blob([blob], { type: mimeType });
    formData.append('content', typedBlob, fileName);
  } else {
    formData.append('content', {
      uri: file.uri,
      name: fileName,
      type: mimeType,
    } as any);
  }

  const res = await pegaFetch(`${DX_V2}/attachments/upload`, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    throw new Error(`Attachment upload failed (${res.status}): ${await res.text()}`);
  }

  const data = await res.json();
  const id = data?.ID ?? data?.id ?? data?.data?.ID;
  if (!id) {
    throw new Error('Upload succeeded but no attachment ID was returned.');
  }
  return { id: String(id), name: fileName, raw: data };
}

/**
 * Helper: Link already-uploaded attachments to a case and optionally update/submit Create assignment
 */
async function attachAndUpdateCase(params: {
  caseId: string;
  assignmentId?: string;
  uploadedFiles: { id: string; name: string }[];
  content?: Record<string, any>;
  category?: string;
  attachmentFieldName?: string;
  saveOnly?: boolean;
}): Promise<void> {
  const encodedCaseId = encodeURIComponent(params.caseId);

  if (params.uploadedFiles.length > 0) {
    const linkRes = await pegaFetch(`${DX_V2}/cases/${encodedCaseId}/attachments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        attachments: params.uploadedFiles.map((att) => ({
          ID: att.id,
          type: 'File',
          category: params.category ?? 'File',
          name: att.name,
          ...(params.attachmentFieldName
            ? { attachmentFieldName: params.attachmentFieldName }
            : {}),
        })),
      }),
    });

    if (!linkRes.ok) {
      throw new Error(`Linking attachment failed (${linkRes.status}): ${await linkRes.text()}`);
    }
  }

  if (params.assignmentId && params.content && Object.keys(params.content).length > 0) {
    const encodedAssignId = encodeURIComponent(params.assignmentId);
    const openRes = await pegaFetch(
      `${DX_V2}/assignments/${encodedAssignId}/actions/Create`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
      }
    );

    const eTag = openRes.headers.get('etag') || openRes.headers.get('ETag') || '';
    const patchPath = params.saveOnly
      ? `${DX_V2}/assignments/${encodedAssignId}/actions/Create/save`
      : `${DX_V2}/assignments/${encodedAssignId}/actions/Create`;

    const patchRes = await pegaFetch(patchPath, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(eTag ? { 'If-Match': eTag } : {}),
      },
      body: JSON.stringify({
        content: params.content,
      }),
    });

    if (!patchRes.ok) {
      const errBody = await patchRes.text();
      if (patchRes.status === 400 && errBody.includes('Error_Invalid_Inputs_content')) {
        console.warn('Pega rejected content on Create action; keeping case and attachments:', errBody);
        return;
      }
      throw new Error(
        `Updating Create assignment failed (${patchRes.status}): ${errBody}`
      );
    }
  }
}

/**
 * 4a. POST - Create a new Photo app 2 submission with one or more photos
 */
export async function createSubmissionWithPhotos(params: {
  caseTypeID?: string;
  content?: Record<string, any>;
  files: SubmissionPhotoInput[];
  category?: string;
  attachmentFieldName?: string;
}): Promise<{
  caseId: string;
  businessId?: string;
  assignmentId?: string;
  uploadedFiles: UploadAttachmentResult[];
}> {
  const uploadedFiles: UploadAttachmentResult[] = [];
  for (const file of params.files) {
    const uploaded = await uploadAttachmentFile({
      uri: file.uri,
      name: file.name,
      type: file.type || 'image/png',
    });
    uploadedFiles.push(uploaded);
  }

  const createRes = await pegaFetch(`${DX_V2}/cases`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      caseTypeID: params.caseTypeID ?? PHOTO_APP_2_CASE_TYPE_ID,
      content: {},
    }),
  });

  if (!createRes.ok) {
    throw new Error(`Case creation failed (${createRes.status}): ${await createRes.text()}`);
  }

  const created = await createRes.json();
  const caseId = String(created?.ID ?? created?.id ?? created?.data?.caseInfo?.ID);
  const businessId = created?.data?.caseInfo?.businessID;
  const assignmentId =
    created?.nextAssignmentInfo?.ID ?? created?.data?.caseInfo?.assignments?.[0]?.ID;

  await attachAndUpdateCase({
    caseId,
    assignmentId,
    uploadedFiles: uploadedFiles.map((f) => ({ id: f.id, name: f.name })),
    content: params.content,
    category: params.category,
    attachmentFieldName: params.attachmentFieldName,
    saveOnly: false,
  });

  return { caseId, businessId, assignmentId, uploadedFiles };
}

/**
 * 4b. POST - Single-file submission compatibility wrapper
 */
export async function submitWithAttachment(params: {
  caseId?: string;
  caseTypeID?: string;
  content?: Record<string, any>;
  file: { uri: string; name: string; type: string };
  category?: string;
  attachmentFieldName?: string;
}): Promise<{ caseId?: string; attachmentId: string }> {
  const uploaded = await uploadAttachmentFile(params.file);

  if (params.caseId) {
    await attachAndUpdateCase({
      caseId: params.caseId,
      uploadedFiles: [{ id: uploaded.id, name: uploaded.name }],
      content: params.content,
      category: params.category,
      attachmentFieldName: params.attachmentFieldName,
      saveOnly: false,
    });
    return { caseId: params.caseId, attachmentId: uploaded.id };
  }

  const created = await createSubmissionWithPhotos({
    caseTypeID: params.caseTypeID ?? PHOTO_APP_2_CASE_TYPE_ID,
    content: params.content,
    files: [params.file],
    category: params.category,
    attachmentFieldName: params.attachmentFieldName,
  });

  return { caseId: created.caseId, attachmentId: uploaded.id };
}

/**
 * 5. POST / PATCH - Save Draft with Attachment (for an active assignment in Pega)
 */
export async function saveDraftWithAttachment(params: {
  assignmentId: string;
  actionId: string;
  caseId?: string;
  content?: Record<string, any>;
  file?: { uri: string; name: string; type: string };
  category?: string;
  attachmentFieldName?: string;
}): Promise<{ attachmentId?: string; savedData: any }> {
  let attachmentId: string | undefined;

  if (params.file) {
    const uploaded = await uploadAttachmentFile(params.file);
    attachmentId = uploaded.id;

    if (params.caseId) {
      await attachAndUpdateCase({
        caseId: params.caseId,
        uploadedFiles: [{ id: uploaded.id, name: uploaded.name }],
        category: params.category,
        attachmentFieldName: params.attachmentFieldName,
      });
    }
  }

  const saveRes = await pegaFetch(
    `${DX_V2}/assignments/${encodeURIComponent(params.assignmentId)}/actions/${encodeURIComponent(
      params.actionId
    )}/save`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        content: params.content ?? {},
      }),
    }
  );

  if (!saveRes.ok) {
    throw new Error(`Saving draft failed (${saveRes.status}): ${await saveRes.text()}`);
  }

  return { attachmentId, savedData: await saveRes.json() };
}

/**
 * 6. POST - Profile Edit (app-level preferences / custom endpoint hook)
 */
export async function updateProfilePreferences(
  profilePatch: Record<string, any>,
  customEndpoint?: string
): Promise<any> {
  if (customEndpoint) {
    const res = await pegaFetch(customEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(profilePatch),
    });
    if (!res.ok) {
      throw new Error(`Profile update failed (${res.status}): ${await res.text()}`);
    }
    return res.json();
  }

  return profilePatch;
}