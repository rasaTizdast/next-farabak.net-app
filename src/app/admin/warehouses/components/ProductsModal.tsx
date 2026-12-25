"use client";

import { message } from "antd";
import axios from "axios";
import { useEffect, useState } from "react";

import { AutoComplete } from "@/components/ui/antd/AutoComplete";
import { Button } from "@/components/ui/antd/Button";
import { DataTable } from "@/components/ui/antd/DataTable";
import { Input } from "@/components/ui/antd/Input";
import { Modal } from "@/components/ui/antd/Modal";
import { useApiMutation } from "@/hooks/useApiMutation";

type WarehouseProduct = {
  warehouseproductid: number; // Add unique identifier for the warehouseproduct record
  ProductId: number;
  Type: string | null;
  Name: string | null;
  quantity: number;
  ProductGradeId: number | null;
  ProductGrade: {
    Grade: string;
    Price: number;
  } | null;
  availableGrades: {
    ProductGradeId: number;
    Grade: string;
    Price: number;
  }[];
};

type Product = {
  ProductId: number;
  Type: string | null;
  ProductGrade?: {
    ProductGradeId: number;
    Grade: string;
    Price: number;
  }[];
};

type UpdateProductBody = {
  quantity?: number;
  ProductGradeId?: number | null;
};

type DeleteResponse = unknown;

type UpdateMutateFn = (url: string, data: UpdateProductBody) => Promise<WarehouseProduct | null>;
type DeleteMutateFn = (url: string) => Promise<DeleteResponse | null>;

async function loadWarehouseProducts(
  whId: number,
  setProductLoading: React.Dispatch<React.SetStateAction<boolean>>,
  setProducts: React.Dispatch<React.SetStateAction<WarehouseProduct[]>>
) {
  setProductLoading(true);
  try {
    const res = await axios.get<WarehouseProduct[]>(`/api/admin/warehouses/${whId}/products`);
    setProducts(res.data);
  } catch (e) {
    console.error(e);
  } finally {
    setProductLoading(false);
  }
}

async function updateProductGrade(
  productId: number,
  gradeId: number | null,
  currentQuantity: number,
  currentWarehouseProductId: number,
  warehouseId: number,
  products: WarehouseProduct[],
  setProducts: React.Dispatch<React.SetStateAction<WarehouseProduct[]>>,
  refreshWarehouses: () => void,
  updateMutate: UpdateMutateFn,
  deleteMutate: DeleteMutateFn
) {
  const existingWithGrade = products.find(
    (p) =>
      p.ProductId === productId &&
      p.ProductGradeId === gradeId &&
      p.warehouseproductid !== currentWarehouseProductId
  );

  if (existingWithGrade) {
    const r1 = await updateMutate(
      `/api/admin/warehouses/${warehouseId}/products/${existingWithGrade.warehouseproductid}`,
      {
        quantity: existingWithGrade.quantity + currentQuantity,
        ProductGradeId: existingWithGrade.ProductGradeId,
      }
    );
    if (r1) {
      await deleteMutate(
        `/api/admin/warehouses/${warehouseId}/products/${currentWarehouseProductId}`
      );
    }
  } else {
    await updateMutate(
      `/api/admin/warehouses/${warehouseId}/products/${currentWarehouseProductId}`,
      { ProductGradeId: gradeId, quantity: currentQuantity }
    );
  }

  const res = await axios.get(`/api/admin/warehouses/${warehouseId}/products`);
  setProducts(res.data);
  refreshWarehouses();
}

async function doUpdateGrade(
  productId: number,
  gradeId: number | null,
  currentQuantity: number,
  currentWarehouseProductId: number,
  warehouseId: number,
  products: WarehouseProduct[],
  setProducts: React.Dispatch<React.SetStateAction<WarehouseProduct[]>>,
  refreshWarehouses: () => void,
  updateMutate: UpdateMutateFn,
  deleteMutate: DeleteMutateFn,
  setActionLoading: React.Dispatch<
    React.SetStateAction<{
      add: boolean;
      modify: Record<number, boolean>;
      remove: Record<number, boolean>;
    }>
  >
) {
  setActionLoading((prev) => ({
    ...prev,
    modify: { ...prev.modify, [currentWarehouseProductId]: true },
  }));
  try {
    await updateProductGrade(
      productId,
      gradeId,
      currentQuantity,
      currentWarehouseProductId,
      warehouseId,
      products,
      setProducts,
      refreshWarehouses,
      updateMutate,
      deleteMutate
    );
  } catch (e) {
    console.error("Error updating grade:", e);
    message.error((e as any)?.response?.data?.error || "خطا در بروزرسانی گرید محصول");
  } finally {
    setActionLoading((prev) => ({
      ...prev,
      modify: { ...prev.modify, [currentWarehouseProductId]: false },
    }));
  }
}

export default function ProductsModal({
  open,
  onClose,
  warehouseId,
  warehouseName,
  allProducts,
  refreshWarehouses,
}: {
  open: boolean;
  onClose: () => void;
  warehouseId?: number;
  warehouseName?: string;
  allProducts: Product[];
  refreshWarehouses: () => void;
}) {
  const [productLoading, setProductLoading] = useState(false);
  const [products, setProducts] = useState<WarehouseProduct[]>([]);
  const { mutate: updateMutate } = useApiMutation<UpdateProductBody, WarehouseProduct>("put");
  const { mutate: deleteMutate } = useApiMutation("delete");
  const { mutate: addMutate, loading: addingProduct } = useApiMutation("post");
  const [addProductId, setAddProductId] = useState("");
  const [addProductName, setAddProductName] = useState("");
  const [addQuantity, setAddQuantity] = useState("0");
  const [addGradeId, setAddGradeId] = useState<string>("");

  // Fetch available grades for the selected product
  const selectedProduct = allProducts.find((p) => String(p.ProductId) === addProductId);
  const availableGrades = selectedProduct?.ProductGrade || [];
  const addQuantityValue = Number(addQuantity);
  const [actionLoading, setActionLoading] = useState<{
    add: boolean;
    modify: Record<number, boolean>;
    remove: Record<number, boolean>;
  }>({ add: false, modify: {}, remove: {} });

  useEffect(() => {
    if (!open || !warehouseId) return;
    loadWarehouseProducts(warehouseId, setProductLoading, setProducts);
  }, [open, warehouseId]);

  const updateQuantity = async (wpId: number, value: number) => {
    if (!warehouseId) return;
    setActionLoading((prev) => ({ ...prev, modify: { ...prev.modify, [wpId]: true } }));
    const res = await updateMutate(`/api/admin/warehouses/${warehouseId}/products/${wpId}`, {
      quantity: value,
    });
    if (res) {
      setProducts((prev) =>
        prev.map((p) => (p.warehouseproductid === wpId ? { ...p, quantity: value } : p))
      );
      refreshWarehouses();
    }
    setActionLoading((prev) => ({ ...prev, modify: { ...prev.modify, [wpId]: false } }));
  };

  const updateGrade = async (
    productId: number,
    gradeId: number | null,
    currentQuantity: number,
    currentWarehouseProductId: number
  ) => {
    if (!warehouseId) return;
    await doUpdateGrade(
      productId,
      gradeId,
      currentQuantity,
      currentWarehouseProductId,
      warehouseId,
      products,
      setProducts,
      refreshWarehouses,
      updateMutate,
      deleteMutate,
      setActionLoading
    );
  };

  const removeProduct = async (product: WarehouseProduct) => {
    if (!warehouseId) return;
    setActionLoading((prev) => ({
      ...prev,
      remove: { ...prev.remove, [product.warehouseproductid]: true },
    }));
    const res = await deleteMutate(
      `/api/admin/warehouses/${warehouseId}/products/${product.warehouseproductid}`
    );
    if (res) {
      setProducts((prev) =>
        prev.filter((p) => p.warehouseproductid !== product.warehouseproductid)
      );
      refreshWarehouses();
    } else {
      message.error("خطا در حذف محصول از انبار");
    }
    setActionLoading((prev) => ({
      ...prev,
      remove: { ...prev.remove, [product.warehouseproductid]: false },
    }));
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={
        <div className="flex items-center gap-2">
          <span className="text-lg font-semibold">محصولات انبار {warehouseName}</span>
          <span className="text-sm text-gray-400">
            {products.length > 0 ? `${products.length} محصول` : "بدون محصول"}
          </span>
        </div>
      }
      width={900}
      style={{ height: "90dvh" }}
    >
      <div className="mb-6 rounded-lg bg-gray-800 p-4">
        <h4 className="mb-4 text-sm font-medium text-gray-300">افزودن محصول جدید</h4>
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex min-w-[250px] flex-1 flex-col gap-2">
            <label htmlFor="warehouse-product-name" className="text-xs text-gray-400">
              نام محصول
            </label>
            <AutoComplete
              aria-label="نام محصول"
              options={allProducts.map((p) => ({
                value: p.Type || "",
                productId: String(p.ProductId),
                label: (
                  <div>
                    <span>{p.Type}</span>
                  </div>
                ),
              }))}
              value={addProductName}
              onChange={(value: string) => {
                setAddProductName(value);
                const foundExact = allProducts.find((x) => (x.Type || "") === value);
                setAddProductId(foundExact ? String(foundExact.ProductId) : "");
                setAddGradeId(""); // Reset grade when product changes
              }}
              onSelect={(value: string, option: Record<string, unknown>) => {
                setAddProductName(value);
                setAddProductId(option.productId as string);
                setAddGradeId(""); // Reset grade when product changes
              }}
              placeholder="جستجو و انتخاب محصول"
            />
            {addProductName && !addProductId && (
              <span className="text-xs text-amber-400">
                برای افزودن، یک مورد معتبر از لیست انتخاب کنید
              </span>
            )}
          </div>
          <div className="flex min-w-[150px] flex-col gap-2">
            <label htmlFor="warehouse-product-grade" className="text-xs text-gray-400">
              گرید محصول
            </label>
            <div className="relative">
              <select
                id="warehouse-product-grade"
                aria-label="گرید محصول"
                className={`w-full rounded border border-gray-600 bg-gray-700 px-3 py-2 text-white transition-[opacity,color] duration-200 ${
                  !selectedProduct || !addProductId ? "cursor-not-allowed opacity-30" : ""
                } ${!selectedProduct || selectedProduct?.ProductGrade?.length === 0 ? "text-transparent" : ""}`}
                value={addGradeId}
                onChange={(e) => setAddGradeId(e.target.value)}
                disabled={!selectedProduct || !addProductId}
              >
                <option value="">بدون گرید</option>
                {availableGrades.map((grade) => (
                  <option key={grade.ProductGradeId} value={grade.ProductGradeId}>
                    گرید {grade.Grade}
                  </option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-0 flex items-center px-3">
                {!selectedProduct ? (
                  <span className="text-xs text-gray-400">ابتدا محصول را انتخاب کنید</span>
                ) : selectedProduct && !availableGrades.length && addProductId ? (
                  <span className="text-xs text-gray-400">بدون گرید</span>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex w-32 flex-col gap-2">
            <label htmlFor="warehouse-product-quantity" className="text-xs text-gray-400">
              تعداد
            </label>
            <Input
              id="warehouse-product-quantity"
              type="number"
              min={1}
              step={1}
              aria-label="تعداد"
              value={addQuantity}
              onChange={(e) => setAddQuantity(e.target.value)}
            />
          </div>
          <Button
            variant="primary"
            className="flex items-center gap-2"
            loading={addingProduct}
            disabled={!addProductId || !Number.isInteger(addQuantityValue) || addQuantityValue < 1}
            onClick={async () => {
              if (!warehouseId) return;
              const pid = parseInt(addProductId || "0");
              const qty = Number(addQuantity);
              if (!pid || !Number.isInteger(qty) || qty < 1) return;

              const result = await addMutate(`/api/admin/warehouses/${warehouseId}/products`, {
                productId: pid,
                quantity: qty,
                ProductGradeId: addGradeId ? parseInt(addGradeId) : null,
              });
              if (result) {
                const res = await axios.get(`/api/admin/warehouses/${warehouseId}/products`);
                setProducts(res.data);

                setAddProductId("");
                setAddProductName("");
                setAddQuantity("0");
                setAddGradeId("");
                refreshWarehouses();
              } else {
                message.error("خطا در افزودن محصول به انبار");
              }
            }}
          >
            <span className="-mt-0.5 text-lg">＋</span>
            افزودن محصول
          </Button>
        </div>
      </div>

      <DataTable<WarehouseProduct>
        dataSource={products}
        rowKey={(r) => r.warehouseproductid}
        loading={productLoading}
        pagination={false}
        columns={[
          { title: "نام محصول", dataIndex: "Type", key: "Type" },
          {
            title: "گرید",
            key: "grade",
            render: (_: unknown, record: WarehouseProduct) => {
              const grades = record.availableGrades || [];
              const isLoading = actionLoading.modify[record.warehouseproductid];
              return (
                <div className="flex min-h-[36px] items-center gap-2">
                  <div className="relative min-w-[150px]">
                    <select
                      aria-label="گرید محصول"
                      className={`w-full rounded border border-gray-600 bg-gray-700 px-3 py-2 text-white transition-opacity duration-200 ${
                        isLoading ? "opacity-50" : ""
                      } ${!grades.length ? "cursor-not-allowed opacity-50" : ""}`}
                      value={record.ProductGradeId || ""}
                      onChange={async (e) => {
                        const value = e.target.value;
                        try {
                          await updateGrade(
                            record.ProductId,
                            value ? parseInt(value) : null,
                            record.quantity,
                            record.warehouseproductid // Pass the warehouseproductid
                          );
                        } catch (error: unknown) {
                          const err = error as { response?: { data?: { error?: string } } };
                          message.error(err.response?.data?.error || "خطا در بروزرسانی گرید محصول");
                        }
                      }}
                      disabled={isLoading || !grades.length}
                      style={{ opacity: isLoading ? 0.5 : 1 }}
                    >
                      <option value="">بدون گرید</option>
                      {grades.map((grade) => (
                        <option key={grade.ProductGradeId} value={grade.ProductGradeId}>
                          گرید {grade.Grade}
                        </option>
                      ))}
                    </select>
                    {isLoading && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <span className="size-4 animate-spin rounded-full border-2 border-blue-400 border-t-transparent"></span>
                      </div>
                    )}
                  </div>
                  {isLoading && (
                    <span className="inline-flex items-center gap-1 text-xs whitespace-nowrap text-blue-400">
                      در حال بروزرسانی...
                    </span>
                  )}
                  {!grades.length && !isLoading && (
                    <span className="text-xs text-gray-400">بدون گرید</span>
                  )}
                </div>
              );
            },
          },
          {
            title: "تعداد",
            key: "quantity",
            render: (_: unknown, record: WarehouseProduct) => (
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={0}
                  step={1}
                  className="w-24"
                  aria-label="تعداد محصول"
                  value={record.quantity}
                  disabled={actionLoading.modify[record.warehouseproductid]}
                  onChange={(e) => {
                    const quantity = Number(e.target.value || "0");
                    if (Number.isInteger(quantity) && quantity >= 0) {
                      updateQuantity(record.warehouseproductid, quantity);
                    }
                  }}
                />
              </div>
            ),
          },
          {
            title: "عملیات",
            key: "actions",
            render: (_: unknown, record: WarehouseProduct) => (
              <Button
                variant="danger"
                loading={actionLoading.remove[record.warehouseproductid]}
                onClick={() => removeProduct(record)}
                className="flex items-center gap-2"
              >
                حذف
              </Button>
            ),
          },
        ]}
      />
    </Modal>
  );
}
