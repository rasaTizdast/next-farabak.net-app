export type PaginatedResponse<T> = {
  data: T[];
  pagination: {
    currentPage: number;
    totalPages: number;
    hasNextPage: boolean;
  };
};

export async function fetchAllPages<T>(
  fetchPage: (page: number) => Promise<PaginatedResponse<T>>
): Promise<T[]> {
  const firstPage = await fetchPage(1);
  if (!Array.isArray(firstPage.data)) throw new Error("Paginated response data must be an array");

  const totalPages = firstPage.pagination?.totalPages;
  if (!Number.isInteger(totalPages) || totalPages < 0) {
    throw new Error("Paginated response must include a valid totalPages value");
  }
  if (firstPage.pagination.currentPage !== 1) {
    throw new Error(`Expected page 1, received page ${firstPage.pagination.currentPage}`);
  }

  const rows = [...firstPage.data];
  for (let page = 2; page <= totalPages; page += 1) {
    const response = await fetchPage(page);
    if (!Array.isArray(response.data)) throw new Error("Paginated response data must be an array");
    if (response.pagination?.currentPage !== page) {
      throw new Error(`Expected page ${page}, received page ${response.pagination?.currentPage}`);
    }
    rows.push(...response.data);
  }

  return rows;
}
