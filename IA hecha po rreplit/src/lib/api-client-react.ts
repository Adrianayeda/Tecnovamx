import { useQuery, useMutation } from "@tanstack/react-query";

const API_BASE = "http://localhost:5000/api";

export interface Person {
  id: number;
  name: string;
  role?: string;
  description?: string;
  photoUrl?: string;
  faceDescriptor: number[];
  createdAt: string;
}

export interface PeopleStats {
  total: number;
  recentlyAdded: number;
}

async function apiFetch(path: string, options?: RequestInit) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...options?.headers },
    ...options,
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

export function useListPeople(_opts?: any) {
  return useQuery<Person[]>({
    queryKey: ["/api/people"],
    queryFn: () => apiFetch("/people.php"),
    staleTime: 30_000,
  });
}

export function useGetPeopleStats(_opts?: any) {
  return useQuery<PeopleStats>({
    queryKey: ["/api/people/stats"],
    queryFn: () => apiFetch("/people_stats.php"),
    staleTime: 30_000,
  });
}

export function useCreatePerson(opts?: { mutation?: { onSuccess?: () => void } }) {
  return useMutation<Person, Error, { data: Omit<Person, "id" | "createdAt"> }>({
    mutationFn: ({ data }) =>
      apiFetch("/people.php", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    onSuccess: opts?.mutation?.onSuccess,
  });
}

export function useDeletePerson(opts?: { mutation?: { onSuccess?: () => void } }) {
  return useMutation<void, Error, { id: number }>({
    mutationFn: ({ id }) =>
      apiFetch(`/people.php?id=${id}`, { method: "DELETE" }),
    onSuccess: opts?.mutation?.onSuccess,
  });
}
