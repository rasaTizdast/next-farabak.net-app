"use client";

import axios from "axios";
import Link from "next/link";
import { useState, useMemo, useRef, useEffect, useId } from "react";
import { FaExternalLinkAlt, FaSort, FaSortUp, FaSortDown, FaTimes } from "react-icons/fa";
import { IoQrCode } from "react-icons/io5";

import { useApiFetch } from "@/hooks/useApiFetch";

import ProductEditModal from "./ProductEditModal";
import ProductGradeButton from "./ProductGradeButton";
import ProductQuantityDisplay from "./ProductQuantityDisplay";
import ProductTableSkeleton from "./ProductTableSkeleton";
import QrCodeModal from "./QrCodeModal";
import { Product } from "../types";
import MinimumAmountSelector from "./MinimumAmountSelector";

type Props = {
  isLoading: boolean;
  products: Product[];
  notFound: boolean;
  setIsModalOpen: (arg0: boolean) => void;
  setCurrentAction: (updatedAction: {
    id: number | number[];
    type: "delete" | "bulk-delete" | "";
    name: string | string[];
  }) => void;
  refetchProducts: () => void;
};

type SortKey = keyof Pick<Product, "Price" | "Available"> | null;

type SortConfig = {
  key: SortKey;
  direction: "ascending" | "descending";
};

async function fetchProductQuantity(
  productId: number,
  loadingQuantities: Record<number, boolean>,
  productQuantities: Record<number, { branches: number; warehouses: number; timestamp: number }>,
  setLoadingQuantities: React.Dispatch<React.SetStateAction<Record<number, boolean>>>,
  setProductQuantities: React.Dispatch<
    React.SetStateAction<
      Record<number, { branches: number; warehouses: number; timestamp: number }>
    >
  >
) {
  if (loadingQuantities[productId]) return;

  const cached = productQuantities[productId];
  const now = Date.now();
  if (cached && now - cached.timestamp < 30000) {
    return;
  }

  setLoadingQuantities((prev) => ({ ...prev, [productId]: true }));

  try {
    const [branchRes, warehouseRes] = await Promise.all([
      axios.get(`/api/admin/branches/product-quantity/${productId}`),
      axios.get(`/api/admin/warehouses/product-quantity/${productId}`),
    ]);

    setProductQuantities((prev) => ({
      ...prev,
      [productId]: {
        branches: branchRes.status === 200 ? branchRes.data.totalQuantity || 0 : 0,
        warehouses: warehouseRes.status === 200 ? warehouseRes.data.totalQuantity || 0 : 0,
        timestamp: now,
      },
    }));
  } catch (error) {
    console.error("Error fetching product quantity:", error);
  } finally {
    setLoadingQuantities((prev) => ({ ...prev, [productId]: false }));
  }
}

const SortableHeader = ({
  children,
  sortKey,
  sortConfig,
  onSort,
}: {
  children: React.ReactNode;
  sortKey: SortKey;
  sortConfig: SortConfig;
  onSort: (key: SortKey) => void;
}) => {
  const sortDirection =
    sortConfig.key === sortKey
      ? sortConfig.direction === "ascending"
        ? "ascending"
        : "descending"
      : "none";

  return (
    <th
      scope="col"
      aria-sort={sortDirection}
      className="cursor-pointer px-6 py-3 select-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none"
      onClick={() => onSort(sortKey)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") onSort(sortKey);
      }}
      tabIndex={0}
    >
      <div className="flex items-center justify-center gap-2">
        {children}
        {sortConfig.key === sortKey ? (
          sortConfig.direction === "ascending" ? (
            <FaSortUp aria-hidden="true" />
          ) : (
            <FaSortDown aria-hidden="true" />
          )
        ) : (
          <FaSort aria-hidden="true" className="text-gray-400" />
        )}
      </div>
    </th>
  );
};

const SubCategoriesPanel = ({
  onClose,
  name,
  subCategories,
}: {
  onClose: () => void;
  name: string;
  subCategories: string[];
}) => {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panelRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const labelledById = useId();

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledById}
      tabIndex={-1}
      className="w-11/12 max-w-lg rounded-lg bg-gray-700 p-6 text-white focus:outline-none"
    >
      <h3 id={labelledById} className="mb-4 text-xl font-semibold">
        زیر دسته‌بندی‌های محصول: {name}
      </h3>
      <ul className="space-y-2">
        {subCategories.map((subCategory) => (
          <li key={subCategory} className="rounded-lg bg-gray-800 p-2 text-white">
            {subCategory}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={onClose}
        className="mt-8 rounded-lg bg-blue-600 px-4 py-2 text-white transition-colors hover:bg-blue-800 focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:outline-none motion-reduce:transition-none"
      >
        بستن
      </button>
    </div>
  );
};

const ProductsTable = ({
  isLoading,
  products,
  notFound,
  setIsModalOpen,
  setCurrentAction,
  refetchProducts,
}: Props) => {
  const [selectedProducts, setSelectedProducts] = useState<number[]>([]);
  const selectedProductsSet = useMemo(() => new Set(selectedProducts), [selectedProducts]);
  useEffect(() => {
    const visibleProductIds = new Set(products.map((product) => product.ProductId));
    setSelectedProducts((selected) =>
      selected.filter((productId) => visibleProductIds.has(productId))
    );
  }, [products]);
  const [productQuantities, setProductQuantities] = useState<
    Record<number, { branches: number; warehouses: number; timestamp: number }>
  >({});
  const [loadingQuantities, setLoadingQuantities] = useState<Record<number, boolean>>({});

  const [sortConfig, setSortConfig] = useState<{
    key: SortKey;
    direction: "ascending" | "descending";
  }>({ key: null, direction: "ascending" });

  const [activeSubCategories, setActiveSubCategories] = useState<{
    name: string;
    subCategories: string[];
  } | null>(null);

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [currentProduct, setCurrentProduct] = useState<Product | null>(null);
  const [isQrCodeModalOpen, setIsQrCodeModalOpen] = useState(false);
  const [qrCodeProduct, setQrCodeProduct] = useState<Product | null>(null);

  const { data: usdRateData } = useApiFetch<{ rate: number | null }>("/api/exchangeRate");
  const usdRate = usdRateData?.rate ?? null;

  // Check if the USD rate is valid
  const isValidRate = usdRate && !isNaN(usdRate) && usdRate > 0;

  // Sorting function
  const sortedProducts = (() => {
    if (!products.length) return [];

    // If no sorting is selected, return products in their original order
    if (sortConfig.key === null) {
      return [...products];
    }

    // Otherwise, apply the selected sort
    return products.toSorted((a, b) => {
      const key = sortConfig.key as keyof Product;

      // Handle potential null values in the comparison
      const valueA = a[key];
      const valueB = b[key];

      // If either value is null or undefined, handle it appropriately
      if (valueA == null && valueB == null) return 0;
      if (valueA == null) return 1; // null values go last
      if (valueB == null) return -1;

      if (valueA < valueB) {
        return sortConfig.direction === "ascending" ? -1 : 1;
      }
      if (valueA > valueB) {
        return sortConfig.direction === "ascending" ? 1 : -1;
      }
      return 0;
    });
  })();

  // Handle sorting
  const handleSort = (key: SortKey) => {
    setSortConfig((prevConfig) => {
      // If clicking the same column that's already sorted
      if (prevConfig.key === key) {
        // If it's ascending, make it descending
        if (prevConfig.direction === "ascending") {
          return {
            key,
            direction: "descending",
          };
        }
        // If it's already descending, clear the sort (back to default)
        else {
          return {
            key: null,
            direction: "ascending",
          };
        }
      }
      // If clicking a different column, sort it ascending
      else {
        return {
          key,
          direction: "ascending",
        };
      }
    });
  };

  // Toggle select all checkbox
  const handleSelectAll = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.checked) {
      setSelectedProducts(sortedProducts.map((p) => p.ProductId));
    } else {
      setSelectedProducts([]);
    }
  };

  // Toggle individual product selection
  const handleSelectProduct = (productId: number) => {
    setSelectedProducts((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const handleBulkAction = (actionType: "delete") => {
    if (selectedProducts.length > 0) {
      setIsModalOpen(true);
      setCurrentAction({
        id: selectedProducts,
        type: `bulk-${actionType}`,
        name: selectedProducts.map((id) => products.find((p) => p.ProductId === id)?.Type || ""),
      });
    }
  };

  // Reset sorting to default
  const resetSorting = () => {
    setSortConfig({
      key: null,
      direction: "ascending",
    });
  };

  const handleEditProduct = (product: Product) => {
    setIsEditModalOpen(true);
    setCurrentProduct(product);
  };

  const qrCodeModalHandler = (product: Product) => {
    setIsQrCodeModalOpen(true);
    setQrCodeProduct(product);
  };

  const fetchProductBranchQuantity = async (productId: number) => {
    fetchProductQuantity(
      productId,
      loadingQuantities,
      productQuantities,
      setLoadingQuantities,
      setProductQuantities
    );
  };

  if (notFound) {
    return (
      <div
        className="w-full rounded-lg bg-slate-800 p-6 text-center text-slate-100 shadow-lg"
        role="status"
      >
        محصولی یافت نشد
      </div>
    );
  }

  return (
    <>
      <p className="mb-2 text-xs text-slate-300 md:hidden">
        برای دیدن قیمت، موجودی و عملیات، جدول را به چپ بکشید.
      </p>
      <div
        className="w-full overflow-x-auto rounded-xl"
        role="region"
        aria-label="جدول محصولات؛ برای دیدن همه ستون‌ها به صورت افقی پیمایش کنید"
        tabIndex={0}
      >
        {/* Sort reset bar */}
        {sortConfig.key !== null && (
          <div className="flex justify-end rounded-t-xl bg-blue-600 p-2">
            <button
              type="button"
              onClick={resetSorting}
              className="flex items-center gap-1 rounded-lg bg-blue-800 px-3 py-1 text-xs text-white transition-colors hover:bg-blue-900 focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:outline-none motion-reduce:transition-none"
            >
              <FaTimes size={10} />
              <span>حذف مرتب‌سازی</span>
            </button>
          </div>
        )}

        {selectedProducts.length > 0 && (
          <div className="flex flex-wrap items-center justify-between rounded-t-xl bg-slate-600 p-4 text-xs lg:text-sm">
            <span className="text-white">{selectedProducts.length} محصول انتخاب شده</span>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => handleBulkAction("delete")}
                className="rounded-lg bg-red-600 px-3 py-1 text-xs text-white transition-colors hover:bg-red-700 focus-visible:ring-2 focus-visible:ring-red-300 focus-visible:outline-none motion-reduce:transition-none"
              >
                حذف محصولات
              </button>
            </div>
          </div>
        )}
        <table
          className="w-full table-auto border-separate border-spacing-0 text-center text-xs whitespace-nowrap text-gray-300 lg:text-sm"
          data-testid="products-table"
        >
          <thead className="bg-slate-800 text-gray-100 uppercase">
            <tr>
              <th scope="col" className="w-12 px-6 py-3">
                <input
                  type="checkbox"
                  aria-label="انتخاب همه محصولات"
                  className="size-4 text-indigo-600 transition-colors duration-150 ease-in-out"
                  checked={
                    sortedProducts.length > 0 && selectedProducts.length === sortedProducts.length
                  }
                  ref={(el) => {
                    if (el) {
                      el.indeterminate =
                        selectedProducts.length > 0 &&
                        selectedProducts.length < sortedProducts.length;
                    }
                  }}
                  onChange={handleSelectAll}
                  disabled={isLoading}
                />
              </th>

              <th scope="col" className="px-6 py-3">
                نام محصول
              </th>
              <th scope="col" className="px-6 py-3">
                دسته‌بندی
              </th>
              <th scope="col" className="px-6 py-3">
                زیر دسته‌بندی
              </th>
              <th scope="col" className="px-6 py-3">
                شناسه محصول
              </th>
              <SortableHeader sortKey="Price" sortConfig={sortConfig} onSort={handleSort}>
                قیمت
              </SortableHeader>
              <SortableHeader sortKey="Available" sortConfig={sortConfig} onSort={handleSort}>
                موجودی
              </SortableHeader>
              <th scope="col" className="px-6 py-3 text-center">
                عملیات
              </th>
            </tr>
          </thead>
          <tbody>
            {isLoading
              ? [...Array(10)].map((_, index) => <ProductTableSkeleton key={index} />)
              : sortedProducts.map((product, index) => (
                  <tr
                    key={product.ProductId}
                    className={`${
                      index % 2 === 0 ? "bg-slate-700" : "bg-slate-600"
                    } transition-colors hover:bg-slate-900 motion-reduce:transition-none`}
                  >
                    <td className="px-6 py-4">
                      <input
                        type="checkbox"
                        aria-label={`انتخاب ${product.Type}`}
                        className="size-4 text-indigo-600 transition duration-150 ease-in-out"
                        checked={selectedProductsSet.has(product.ProductId)}
                        onChange={() => handleSelectProduct(product.ProductId)}
                      />
                    </td>
                    <td className="px-6 py-4">{product.Type}</td>
                    <td className="px-6 py-4">{product.categoryName}</td>
                    <td className="px-6 py-4">
                      {product.CategoryContentIds?.length > 1 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setActiveSubCategories({
                              name: product.Type,
                              subCategories: product.CategoryContentIds.map((sub) => sub.Name),
                            })
                          }
                          className="rounded-lg bg-blue-600 px-4 py-2 text-white transition-colors hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:outline-none motion-reduce:transition-none"
                        >
                          مشاهده
                        </button>
                      ) : (
                        <span>{product.CategoryContentIds?.[0]?.Name || "بدون زیردسته‌بندی"}</span>
                      )}
                    </td>

                    <td className="px-6 py-4">{product.productSlug}</td>
                    <td className="group relative cursor-help px-6 py-4">
                      <span className="absolute bottom-full left-1/2 -mb-3 -translate-x-1/2 rounded bg-blue-900 px-2 py-1 text-xs font-extralight whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100">
                        قیمت دلار:{" "}
                        {isValidRate ? (
                          <span className="font-normal">
                            {Math.floor(usdRate!).toLocaleString("fa-IR")} تومان
                          </span>
                        ) : (
                          <span className="font-normal text-yellow-300">خطا در دریافت نرخ ارز</span>
                        )}
                      </span>
                      {product.Price === null ||
                      product.Price === undefined ||
                      +product.Price === 0 ? (
                        <span className="text-gray-400 italic">بدون قیمت</span>
                      ) : !isValidRate ? (
                        <span className="font-medium text-yellow-300">خطا در دریافت نرخ ارز</span>
                      ) : product.Discount && +product.Discount > 0 ? (
                        <div className="flex flex-col items-center">
                          <span className="text-red-400 line-through">
                            {Math.floor(+product.Price * usdRate!).toLocaleString("fa-IR") +
                              " تومان"}
                          </span>
                          <span className="font-semibold text-green-400">
                            {Math.floor(
                              (+product.Price - +product.Discount) * usdRate!
                            ).toLocaleString("fa-IR") + " تومان"}
                          </span>
                        </div>
                      ) : (
                        <span className="text-white">
                          {Math.floor(+product.Price * usdRate!).toLocaleString("fa-IR") + " تومان"}
                        </span>
                      )}
                    </td>

                    <td className="px-6 py-4">
                      <ProductQuantityDisplay
                        branchCount={productQuantities[product.ProductId]?.branches ?? 0}
                        warehouseCount={productQuantities[product.ProductId]?.warehouses ?? 0}
                        productId={product.ProductId}
                        Available={product.Available}
                        isLoading={loadingQuantities[product.ProductId]}
                        onHover={() => {
                          if (
                            !productQuantities[product.ProductId] &&
                            !loadingQuantities[product.ProductId]
                          ) {
                            fetchProductBranchQuantity(product.ProductId);
                          }
                        }}
                      />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex justify-center gap-2">
                        <button
                          type="button"
                          aria-label="کد QR"
                          onClick={() => qrCodeModalHandler(product)}
                          className={`${product.QrCode_Key ? "bg-violet-800" : "bg-sky-600"} ${
                            product.QrCode_Key ? "hover:bg-violet-900" : "hover:bg-sky-700"
                          } rounded-lg p-2 transition-colors focus-visible:ring-2 focus-visible:ring-blue-300 focus-visible:outline-none motion-reduce:transition-none`}
                        >
                          <IoQrCode size={20} color="#fff" />
                        </button>

                        <ProductGradeButton product={product} />
                        <MinimumAmountSelector
                          product={product}
                          refetchProducts={refetchProducts}
                        />

                        <button
                          type="button"
                          onClick={() => handleEditProduct(product)}
                          aria-label={`ویرایش ${product.Type}`}
                          className="rounded-lg bg-yellow-600 px-2 py-1 text-white transition-colors hover:bg-yellow-700 focus-visible:ring-2 focus-visible:ring-yellow-300 focus-visible:outline-none motion-reduce:transition-none"
                        >
                          ویرایش
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setIsModalOpen(true);
                            setCurrentAction({
                              id: product.ProductId,
                              type: "delete",
                              name: product.Type,
                            });
                          }}
                          aria-label={`حذف ${product.Type}`}
                          className="rounded-lg bg-red-600 px-2 py-1 text-white transition-colors hover:bg-red-700 focus-visible:ring-2 focus-visible:ring-red-300 focus-visible:outline-none motion-reduce:transition-none"
                          data-testid="delete-product-button"
                        >
                          حذف
                        </button>

                        <Link
                          href={`/products/${product.link}`}
                          target="_blank"
                          aria-label={`مشاهده ${product.Type}`}
                          className="flex items-center gap-2 rounded-lg bg-emerald-600 px-2 py-1 text-white transition-colors hover:bg-emerald-700 focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:outline-none motion-reduce:transition-none"
                        >
                          مشاهده
                          <FaExternalLinkAlt size={12} />
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
        {activeSubCategories && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
            <SubCategoriesPanel
              onClose={() => setActiveSubCategories(null)}
              name={activeSubCategories.name}
              subCategories={activeSubCategories.subCategories}
            />
          </div>
        )}
      </div>

      {isEditModalOpen && (
        <ProductEditModal
          product={currentProduct}
          onClose={() => setIsEditModalOpen(false)}
          refetchProducts={refetchProducts}
          setIsEditModalOpen={setIsEditModalOpen}
        />
      )}

      {isQrCodeModalOpen && (
        <QrCodeModal
          onClose={setIsQrCodeModalOpen}
          product={qrCodeProduct}
          refetchProducts={refetchProducts}
        />
      )}
    </>
  );
};

export default ProductsTable;
