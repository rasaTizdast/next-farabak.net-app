import { describe, expect, it, vi } from "vitest";

import { fetchAllPages } from "@/lib/pagination/fetch-all-pages";

describe("fetchAllPages", () => {
  it("loads every reported page in order", async () => {
    const fetchPage = vi.fn(async (page: number) => ({
      data: [`item-${page}`],
      pagination: {
        currentPage: page,
        totalPages: 3,
        hasNextPage: page < 3,
      },
    }));

    await expect(fetchAllPages(fetchPage)).resolves.toEqual(["item-1", "item-2", "item-3"]);
    expect(fetchPage.mock.calls.map(([page]) => page)).toEqual([1, 2, 3]);
  });

  it("returns the first page for an empty result", async () => {
    const fetchPage = vi.fn(async () => ({
      data: [],
      pagination: { currentPage: 1, totalPages: 0, hasNextPage: false },
    }));

    await expect(fetchAllPages(fetchPage)).resolves.toEqual([]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("fails when a requested page is silently reset by the API", async () => {
    const fetchPage = vi.fn(async (page: number) => ({
      data: [`item-${page}`],
      pagination: {
        currentPage: page === 2 ? 1 : page,
        totalPages: 2,
        hasNextPage: page === 1,
      },
    }));

    await expect(fetchAllPages(fetchPage)).rejects.toThrow("Expected page 2, received page 1");
  });
});
