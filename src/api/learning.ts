import { AuthFetchFn, apiRequest } from './client';

export async function listCourses(fetcher: AuthFetchFn = fetch) {
  const res = await apiRequest<Array<Record<string, unknown>>>(fetcher, '/api/v1/courses');
  return res;
}

export async function getCourse(courseId: string, fetcher: AuthFetchFn = fetch) {
  const res = await apiRequest<Record<string, unknown>>(
    fetcher,
    `/api/v1/courses/${encodeURIComponent(courseId)}`
  );
  return res.data;
}

export async function getLesson(lessonId: string, fetcher: AuthFetchFn = fetch) {
  const res = await apiRequest<Record<string, unknown>>(
    fetcher,
    `/api/v1/lessons/${encodeURIComponent(lessonId)}`
  );
  return res.data;
}

export async function searchGlossary(query?: string, fetcher: AuthFetchFn = fetch) {
  const qs = query ? `?q=${encodeURIComponent(query)}` : '';
  const res = await apiRequest<Array<Record<string, unknown>>>(fetcher, `/api/v1/glossary${qs}`);
  return res;
}

export async function updateLessonCompletion(
  authFetch: AuthFetchFn,
  lessonId: string,
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED' | 'NEEDS_REVIEW'
) {
  const res = await apiRequest<{ lessonSlug: string; status: string; updatedAt: string }>(
    authFetch,
    `/api/v1/learning/progress/lessons/${encodeURIComponent(lessonId)}`,
    { method: 'PUT', json: { status } }
  );
  return res.data;
}

export async function getLearnerCompetenciesSummary(authFetch: AuthFetchFn) {
  const res = await apiRequest<Array<Record<string, unknown>>>(
    authFetch,
    '/api/v1/learning/competencies'
  );
  return res.data;
}

export async function getLearnerRecommendationsList(authFetch: AuthFetchFn) {
  const res = await apiRequest<Array<Record<string, unknown>>>(
    authFetch,
    '/api/v1/learning/recommendations'
  );
  return res.data;
}
