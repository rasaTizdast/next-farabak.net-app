import React, { useState, useEffect } from "react";
import { toast } from "react-hot-toast";
import { FaTimes } from "react-icons/fa";

import { fetchUsdToRialRate } from "@/helpers/Usd2RialRate";
import { useApiMutation } from "@/hooks/useApiMutation";
import { useModalA11y } from "@/hooks/useModalA11y";

import { Product } from "../types";
import GradeList from "./GradeList";

type Props = {
  product: Product;
  onClose: () => void;
};

type GradeForm = {
  grade: string;
  price: number;
  discount: number;
};

const ProductGradeModal = ({ product, onClose }: Props) => {
  const panelRef = useModalA11y<HTMLDivElement>({ onClose });
  const [formData, setFormData] = useState<GradeForm>({
    grade: "",
    price: 0,
    discount: 0,
  });
  const [gradeListVersion, setGradeListVersion] = useState(0);
  const { mutate: addGrade, loading: isSubmitting } = useApiMutation("post");
  const [usdRate, setUsdRate] = useState<number | null>(null);

  useEffect(() => {
    const fetchExchangeRate = async () => {
      try {
        const rate = await fetchUsdToRialRate();
        setUsdRate(rate);
      } catch (error) {
        console.error("Failed to fetch USD rate:", error);
        setUsdRate(null);
      }
    };
    fetchExchangeRate();
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;

    if (name === "grade") {
      // Only allow English letters
      if (/^[A-Za-z]*$/.test(value)) {
        setFormData((prev) => ({ ...prev, [name]: value.toUpperCase() }));
      }
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.grade || !formData.price || formData.price <= 0) {
      toast.error("لطفاً تمام فیلدها را پر کنید");
      return;
    }

    const res = await addGrade("/api/products/grades", {
      productId: product.ProductId,
      grade: formData.grade,
      price: Number(formData.price),
      discount: Number(formData.discount),
    });

    if (res) {
      toast.success("گرید محصول با موفقیت اضافه شد");
      setFormData({ grade: "", price: 0, discount: 0 });
      setGradeListVersion((version) => version + 1);
    }
  };

  const isValidRate = usdRate && !isNaN(usdRate) && usdRate > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-[2px]">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-grade-title"
        tabIndex={-1}
        className="max-h-[calc(100dvh-1.5rem)] w-full max-w-xl overflow-y-auto overscroll-contain rounded-xl border border-slate-500 bg-slate-800 p-4 text-white shadow-xl sm:p-6"
      >
        <div className="mb-6 flex items-center justify-between">
          <h3 id="product-grade-title" className="text-xl font-bold sm:text-2xl">
            مدیریت گرید‌های محصول
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="rounded-full bg-slate-700 p-2 transition-colors hover:bg-slate-600"
          >
            <FaTimes />
          </button>
        </div>

        {/* Product Info */}
        <div className="mb-6 rounded-lg bg-slate-700/50 p-4">
          <h4 className="mb-3 text-lg font-semibold">{product.Type}</h4>
          <div className="grid gap-3">
            {!isValidRate ? (
              <>
                <div className="space-y-2">
                  <div className="h-6 w-32 animate-pulse rounded-md bg-slate-600" />
                  <div className="h-7 w-full animate-pulse rounded-md bg-slate-600" />
                </div>
                {product.Discount && Number(product.Discount) > 0 && (
                  <div className="space-y-2">
                    <div className="h-6 w-32 animate-pulse rounded-md bg-slate-600" />
                    <div className="h-7 w-full animate-pulse rounded-md bg-slate-600" />
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex items-center justify-between rounded-md bg-slate-700 p-3">
                  <span className="text-gray-300">قیمت اصلی:</span>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-white">
                      ${Number(product.Price).toFixed(2)}
                    </span>
                    <span className="text-gray-400">/</span>
                    <span className="font-medium text-white">
                      {Math.floor(Number(product.Price) * usdRate!).toLocaleString("fa-IR")} تومان
                    </span>
                  </div>
                </div>
                {product.Discount && Number(product.Discount) > 0 && (
                  <div className="flex items-center justify-between rounded-md bg-slate-700 p-3">
                    <span className="text-gray-300">تخفیف:</span>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white">
                        ${Number(product.Discount).toFixed(2)}
                      </span>
                      <span className="text-gray-400">/</span>
                      <span className="font-medium text-white">
                        {Math.floor(Number(product.Discount) * usdRate!).toLocaleString("fa-IR")}{" "}
                        تومان
                      </span>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Grade Form */}
        <form onSubmit={handleSubmit} className="mb-6 space-y-4">
          <div className="space-y-3">
            <div>
              <label htmlFor="grade-letter" className="mb-2 block text-sm text-gray-300">
                گرید (فقط حروف انگلیسی مجاز است)
              </label>
              <input
                id="grade-letter"
                type="text"
                name="grade"
                aria-label="گرید"
                value={formData.grade}
                onChange={handleInputChange}
                maxLength={1}
                className="w-full rounded-md border border-slate-600 bg-slate-700/50 p-3 text-white transition-[border-color,box-shadow] focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                placeholder="مثال: A"
              />
            </div>

            <div>
              <label htmlFor="grade-price" className="mb-2 block text-sm text-gray-300">
                قیمت (دلار)
              </label>
              <input
                id="grade-price"
                type="number"
                name="price"
                aria-label="قیمت"
                value={formData.price}
                onChange={handleInputChange}
                min="0"
                step="0.01"
                className="w-full rounded-md border border-slate-600 bg-slate-700/50 p-3 text-white transition-[border-color,box-shadow] focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
              {isValidRate && formData.price > 0 && (
                <span className="mt-2 block text-sm text-gray-400">
                  معادل {Math.floor(Number(formData.price) * usdRate!).toLocaleString("fa-IR")}{" "}
                  تومان
                </span>
              )}
            </div>

            <div>
              <label htmlFor="grade-discount" className="mb-2 block text-sm text-gray-300">
                تخفیف (دلار)
              </label>
              <input
                id="grade-discount"
                type="number"
                name="discount"
                aria-label="تخفیف"
                value={formData.discount}
                onChange={handleInputChange}
                min="0"
                step="0.01"
                className="w-full rounded-md border border-slate-600 bg-slate-700/50 p-3 text-white transition-[border-color,box-shadow] focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              />
              {isValidRate && formData.discount > 0 && (
                <span className="mt-2 block text-sm text-gray-400">
                  معادل {Math.floor(Number(formData.discount) * usdRate!).toLocaleString("fa-IR")}{" "}
                  تومان
                </span>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-md bg-blue-600 p-3 font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? "در حال ثبت..." : "افزودن گرید"}
          </button>
        </form>

        {/* List of existing grades */}
        <GradeList key={gradeListVersion} productId={product.ProductId} />
      </div>
    </div>
  );
};

export default ProductGradeModal;
