import { AuthFetchFn, apiRequest } from './client';

export async function requestArtifactUploadUrl(
  authFetch: AuthFetchFn,
  payload: {
    filename: string;
    mimeType: string;
    sizeBytes: number;
    kind: 'checkpoint' | 'pytorch_export' | 'metrics_curve' | 'report' | 'dataset_snapshot';
    experimentId?: string | null;
    jobId?: string | null;
  }
) {
  const res = await apiRequest<{
    artifact: Record<string, unknown>;
    uploadToken: string;
    uploadUrl: string;
    expiresAt: string;
    maxBytes: number;
  }>(authFetch, '/api/v1/artifacts/upload-requests', {
    method: 'POST',
    json: payload,
  });
  return res.data;
}

export async function uploadStagedArtifact(
  authFetch: AuthFetchFn,
  uploadUrl: string,
  content: BodyInit,
  contentType = 'application/octet-stream'
) {
  const res = await apiRequest<{ artifactId: string; sizeBytes: number; sha256: string }>(
    authFetch,
    uploadUrl,
    {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: content,
    }
  );
  return res.data;
}

export async function completeArtifactUpload(authFetch: AuthFetchFn, artifactId: string) {
  const res = await apiRequest<{ artifact: Record<string, unknown> }>(
    authFetch,
    `/api/v1/artifacts/${encodeURIComponent(artifactId)}/complete-upload`,
    { method: 'POST' }
  );
  return res.data.artifact;
}

export async function getArtifactDetail(authFetch: AuthFetchFn, artifactId: string) {
  const res = await apiRequest<{ artifact: Record<string, unknown> }>(
    authFetch,
    `/api/v1/artifacts/${encodeURIComponent(artifactId)}`
  );
  return res.data.artifact;
}
