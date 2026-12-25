import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode, useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAxiosGet, mockMutate, mockSetIsEditModalOpen } = vi.hoisted(() => ({
  mockAxiosGet: vi.fn(),
  mockMutate: vi.fn(),
  mockSetIsEditModalOpen: vi.fn(),
}));

vi.mock("axios", () => ({ default: { get: mockAxiosGet } }));

vi.mock("react-hot-toast", () => ({
  default: { error: vi.fn(), success: vi.fn() },
  toast: { error: vi.fn(), success: vi.fn() },
}));

vi.mock("@/hooks/useApiFetch", () => ({
  useApiFetch: () => ({ data: [], loading: false, error: null, refetch: vi.fn() }),
}));

vi.mock("@/hooks/useApiMutation", () => ({
  useApiMutation: () => ({ mutate: mockMutate, loading: false, error: null, reset: vi.fn() }),
}));

vi.mock("../EditModalOverview", () => ({
  default: ({ onLoadedChange }: { onLoadedChange: (loaded: boolean) => void }) => {
    useEffect(() => onLoadedChange(true), [onLoadedChange]);
    return null;
  },
}));

vi.mock("../EditModalProductBlog", () => ({ default: () => null }));

vi.mock("../ProductBasicsSection", () => ({ default: () => null }));
vi.mock("../ProductCategorySection", () => ({ default: () => null }));
vi.mock("../ProductImagesSection", () => ({ default: () => null }));
vi.mock("../ProductPricingSection", () => ({ default: () => null }));
vi.mock("../ProductKeywordsSection", () => ({ default: () => null }));
vi.mock("../ProductSeoSection", () => ({ default: () => null }));

vi.mock("../ProductSpecsSection", () => ({
  default: ({
    onSpecsLoadChange,
    onFaqsLoadChange,
  }: {
    onSpecsLoadChange: (loaded: boolean) => void;
    onFaqsLoadChange: (loaded: boolean) => void;
  }) => {
    useEffect(() => {
      onSpecsLoadChange(true);
      onFaqsLoadChange(true);
    }, [onFaqsLoadChange, onSpecsLoadChange]);
    return null;
  },
}));

import type { OverviewDetail, Product } from "../../types";
import ProductForm from "../ProductForm";

const product: Product = {
  ProductId: 501,
  Name: "Retry fixture product",
  Type: "Retry fixture type",
  CategoryId: 1,
  CategoryContentId: "10",
  CategoryContentIds: [{ CategoryContentId: 10, Name: "Fixture subcategory" }],
  categoryName: "Fixture category",
  subCategoryName: "Fixture subcategory",
  productSlug: "retry-fixture-product",
  Price: "0",
  Discount: "0",
  Available: true,
  Description: "retry fixture",
  SEO_Title: "Retry fixture",
  SEO_Description: "Retry fixture product",
  link: "retry-fixture-product",
  img1: "",
  img2: "",
  QrCode_Key: null,
  QrCode_expiryDays: null,
  productBlog: "",
  Minimum_Amount: 0,
  Maximum_Amount: 0,
};

const overviewDetail: OverviewDetail = {
  ProductOverviewDetailsId: 801,
  Title: "Retry fixture overview detail",
  Description: "Fixture description",
  Img: "/fixture.png",
  ProductName: product.Type,
  selected: false,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

describe("ProductForm overview-detail selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    let detailUpdateAttempts = 0;
    mockAxiosGet.mockImplementation((url: string) =>
      Promise.resolve({
        data: url === "/api/productOverviewDetails/getAll" ? [overviewDetail] : [],
      })
    );
    mockMutate.mockImplementation((url: string) => {
      if (url === "/api/productOverviewDetails/update") {
        detailUpdateAttempts += 1;
        return Promise.resolve(detailUpdateAttempts === 1 ? null : { success: true });
      }
      return Promise.resolve({ success: true });
    });
  });

  it("keeps the selected detail in the parent form after a failed save and retries it", async () => {
    render(
      <ProductForm
        product={product}
        onClose={vi.fn()}
        refetchProducts={vi.fn()}
        setIsEditModalOpen={mockSetIsEditModalOpen}
      />
    );

    const selectButton = await screen.findByRole("button", { name: "انتخاب" });
    await waitFor(() => expect(screen.getByRole("button", { name: "ذخیره" })).toBeEnabled());
    fireEvent.click(selectButton);
    expect(await screen.findByRole("button", { name: "انتخاب شده" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ذخیره" }));
    await waitFor(() =>
      expect(
        mockMutate.mock.calls.filter(([url]) => url === "/api/productOverviewDetails/update")
      ).toHaveLength(1)
    );
    const firstUpdate = mockMutate.mock.calls.find(
      ([url]) => url === "/api/productOverviewDetails/update"
    );
    expect(firstUpdate?.[1]).toMatchObject({
      productId: product.ProductId,
      selectedDetails: [expect.objectContaining({ ProductOverviewDetailsId: 801 })],
    });
    expect(screen.getByRole("button", { name: "انتخاب شده" })).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "ویرایش محصول" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "ذخیره" }));
    await waitFor(() =>
      expect(
        mockMutate.mock.calls.filter(([url]) => url === "/api/productOverviewDetails/update")
      ).toHaveLength(2)
    );
    const secondUpdate = mockMutate.mock.calls.filter(
      ([url]) => url === "/api/productOverviewDetails/update"
    )[1];
    expect(secondUpdate?.[1]).toMatchObject({
      productId: product.ProductId,
      selectedDetails: [expect.objectContaining({ ProductOverviewDetailsId: 801 })],
    });
    await waitFor(() => expect(mockSetIsEditModalOpen).toHaveBeenCalledWith(false));
  });

  it("ignores an older Strict Mode load that finishes after a selection change", async () => {
    const firstAllDetails = deferred<{ data: OverviewDetail[] }>();
    const secondAllDetails = deferred<{ data: OverviewDetail[] }>();
    const firstProductDetails = deferred<{ data: OverviewDetail[] }>();
    const secondProductDetails = deferred<{ data: OverviewDetail[] }>();
    let allDetailsRequests = 0;
    let productDetailsRequests = 0;
    mockAxiosGet.mockImplementation((url: string) => {
      if (url === "/api/productOverviewDetails/getAll") {
        allDetailsRequests += 1;
        return [firstAllDetails, secondAllDetails][allDetailsRequests - 1].promise;
      }

      productDetailsRequests += 1;
      return [firstProductDetails, secondProductDetails][productDetailsRequests - 1].promise;
    });

    render(
      <StrictMode>
        <ProductForm
          product={product}
          onClose={vi.fn()}
          refetchProducts={vi.fn()}
          setIsEditModalOpen={mockSetIsEditModalOpen}
        />
      </StrictMode>
    );

    await waitFor(() => {
      expect(allDetailsRequests).toBe(2);
      expect(productDetailsRequests).toBe(2);
    });

    await act(async () => {
      secondAllDetails.resolve({ data: [overviewDetail] });
      secondProductDetails.resolve({ data: [] });
      await Promise.all([secondAllDetails.promise, secondProductDetails.promise]);
    });

    const selectButton = await screen.findByRole("button", { name: "انتخاب" });
    await waitFor(() => expect(screen.getByRole("button", { name: "ذخیره" })).toBeEnabled());
    fireEvent.click(selectButton);
    expect(await screen.findByRole("button", { name: "انتخاب شده" })).toBeInTheDocument();

    await act(async () => {
      firstAllDetails.resolve({ data: [overviewDetail] });
      firstProductDetails.resolve({ data: [] });
      await Promise.all([firstAllDetails.promise, firstProductDetails.promise]);
    });

    expect(screen.getByRole("button", { name: "انتخاب شده" })).toBeInTheDocument();
  });
});
