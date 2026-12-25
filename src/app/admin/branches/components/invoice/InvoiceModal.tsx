"use client";

import { Alert, Button, Modal, Steps, message } from "antd";
import moment from "jalali-moment";
import React, { useState, useEffect, useRef } from "react";

import { fetchUsdToRialRate } from "@/helpers/Usd2RialRate";
import { useApiMutation } from "@/hooks/useApiMutation";

import { Branch, Invoice } from "../types";
import CustomerInfoStep from "./steps/CustomerInfoStep";
import ProductSelectionStep from "./steps/ProductSelectionStep";
import ReviewStep from "./steps/ReviewStep";
import { SelectedProduct, ProductWithWarranty } from "./steps/types";
import WarrantyStep from "./steps/WarrantyStep";

interface InvoiceModalProps {
  visible: boolean;
  onClose: () => void;
  branch: Branch;
  onSuccess?: () => void;
}

async function submitInvoice(
  setIsLoading: React.Dispatch<React.SetStateAction<boolean>>,
  productsWithWarranty: ProductWithWarranty[],
  invoice: Partial<Invoice>,
  branch: Branch,
  createInvoiceMutate: (url: string, data: unknown) => Promise<unknown>,
  setSubmitError: React.Dispatch<React.SetStateAction<string | null>>,
  onSuccess?: () => void,
  handleClose?: () => void
) {
  setIsLoading(true);
  setSubmitError(null);
  try {
    const individualItems = productsWithWarranty.map((item) => ({
      ProductId: item.ProductId,
      quantity: 1,
      price: item.price,
      total_price: item.price,
      warranty: item.warranty.hasWarranty ? { ...item.warranty, hasWarranty: true } : null,
    }));

    const invoiceData = {
      ...invoice,
      products: individualItems,
    };

    const result = await createInvoiceMutate("/api/admin/invoices", {
      branchId: branch.branchid,
      invoiceData,
    });

    if (!result) {
      setSubmitError("خطا در ثبت فاکتور");
      return;
    }

    message.success("فاکتور با موفقیت ثبت شد");

    if (onSuccess) {
      onSuccess();
    } else {
      handleClose?.();
    }
  } catch (error) {
    console.error("Error creating invoice:", error);
    setSubmitError("خطا در ثبت فاکتور");
  } finally {
    setIsLoading(false);
  }
}

const InvoiceModal: React.FC<InvoiceModalProps> = ({ visible, onClose, branch, onSuccess }) => {
  const { mutate: createInvoiceMutate, loading: isSubmitting } = useApiMutation("post");
  const [currentStep, setCurrentStep] = useState(0);
  const [usdToRialRate, setUsdToRialRate] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitErrorRef = useRef<HTMLDivElement>(null);
  const [modalWidth, setModalWidth] = useState(1000);
  const [invoice, setInvoice] = useState<Partial<Invoice>>({
    Fullname: "",
    Phonenumber: "",
    UserId: branch?.UserID,
    TotalAmount: 0,
    Checked: true,
    Date: moment().locale("fa").format("YYYY-MM-DDTHH:mm:ss"),
  });
  const [selectedProducts, setSelectedProducts] = useState<SelectedProduct[]>([]);
  const [productsWithWarranty, setProductsWithWarranty] = useState<ProductWithWarranty[]>([]);

  const getExchangeRate = async () => {
    const rate = await fetchUsdToRialRate();
    setUsdToRialRate(rate);
  };

  const resetForm = () => {
    setCurrentStep(0);
    setSubmitError(null);
    setInvoice({
      Fullname: "",
      Phonenumber: "",
      UserId: branch?.UserID,
      TotalAmount: 0,
      Checked: true,
      Date: moment().locale("fa").format("YYYY-MM-DDTHH:mm:ss"),
    });
    setSelectedProducts([]);
    setProductsWithWarranty([]);
  };

  const handleAfterOpenChange = (open: boolean) => {
    if (open) {
      getExchangeRate();
    } else {
      resetForm();
    }
  };

  useEffect(() => {
    if (!submitError) return;
    submitErrorRef.current?.scrollIntoView({ block: "nearest" });
    submitErrorRef.current?.focus({ preventScroll: true });
  }, [submitError]);

  const handleClose = () => {
    onClose();
  };

  useEffect(() => {
    const updateWidth = () => {
      setModalWidth(window.innerWidth < 768 ? window.innerWidth - 32 : 1000);
    };
    updateWidth();
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, []);

  const steps = [
    {
      title: "مشخصات خریدار",
      content: (
        <CustomerInfoStep
          invoice={invoice}
          onUpdate={(values) => setInvoice({ ...invoice, ...values })}
        />
      ),
    },
    {
      title: "انتخاب محصولات",
      content: (
        <ProductSelectionStep
          branchId={branch?.branchid}
          selectedProducts={selectedProducts}
          setSelectedProducts={setSelectedProducts}
          usdToRialRate={usdToRialRate}
          onUpdate={(products, totalAmount) => {
            setSelectedProducts(products);
            setInvoice({ ...invoice, TotalAmount: totalAmount });
          }}
        />
      ),
    },
    {
      title: "تنظیم گارانتی",
      content: (
        <WarrantyStep
          selectedProducts={selectedProducts}
          branch={branch}
          productsWithWarranty={productsWithWarranty}
          setProductsWithWarranty={setProductsWithWarranty}
        />
      ),
    },
    {
      title: "بررسی نهایی",
      content: (
        <ReviewStep invoice={invoice as Invoice} productsWithWarranty={productsWithWarranty} />
      ),
    },
  ];

  const handleNext = () => {
    if (currentStep === 0) {
      if (!invoice.Fullname?.trim() || !invoice.Phonenumber?.trim()) {
        message.error("لطفا تمام اطلاعات خریدار را وارد کنید");
        return;
      }
      // Normalize Persian/Arabic digits before validating (same rule as the input: ^09\d{9}$)
      const normalizedPhone = invoice.Phonenumber.replace(/[۰-۹]/g, (d) =>
        String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))
      ).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
      if (!/^09\d{9}$/.test(normalizedPhone)) {
        message.error("شماره تماس معتبر نیست (مثال: 09123456789)");
        return;
      }
      if (normalizedPhone !== invoice.Phonenumber) {
        setInvoice({ ...invoice, Phonenumber: normalizedPhone });
      }
    }

    if (currentStep === 1 && selectedProducts.length === 0) {
      message.error("لطفا حداقل یک محصول انتخاب کنید");
      return;
    }

    setCurrentStep(currentStep + 1);
  };

  const handlePrev = () => {
    setCurrentStep(currentStep - 1);
  };

  const handleSubmit = async () => {
    // Guard against stale/incomplete warranty data before submitting:
    // every selected unit must have exactly one row, and every warranty row
    // with hasWarranty must carry a server-issued code + valid dates.
    for (const product of selectedProducts) {
      const rows = productsWithWarranty.filter((p) => p.ProductId === product.ProductId);
      if (rows.length !== product.quantity) {
        message.error(
          `تعداد ردیف‌های گارانتی محصول «${product.Name || product.ProductId}» با تعداد انتخاب‌شده هم‌خوانی ندارد. لطفاً به مرحله گارانتی بازگردید.`
        );
        return;
      }
    }
    const stale = productsWithWarranty.filter(
      (p) => !selectedProducts.some((s) => s.ProductId === p.ProductId)
    );
    if (stale.length > 0) {
      message.error(
        "اطلاعات گارانتی با محصولات انتخاب‌شده هم‌خوانی ندارد. لطفاً به مرحله گارانتی بازگردید."
      );
      return;
    }
    const missingCode = productsWithWarranty.some(
      (item) =>
        item.warranty?.hasWarranty &&
        (!item.warranty.warrantycode || !item.warranty.startdate || !item.warranty.expirydate)
    );
    if (missingCode) {
      message.error(
        "برخی کدهای گارانتی تولید نشده‌اند. لطفاً به مرحله گارانتی بازگردید و دوباره تلاش کنید."
      );
      return;
    }

    await submitInvoice(
      setIsLoading,
      productsWithWarranty,
      invoice,
      branch,
      createInvoiceMutate,
      setSubmitError,
      onSuccess,
      handleClose
    );
  };

  return (
    <Modal
      title="ایجاد فاکتور جدید"
      open={visible}
      onCancel={handleClose}
      width={modalWidth}
      footer={null}
      maskClosable={true}
      destroyOnHidden={true}
      afterOpenChange={handleAfterOpenChange}
      style={{ direction: "rtl" }}
      className="invoice-modal [&_.ant-modal-header]:mb-5! [&_.ant-modal-header]:pb-2.5!"
      modalRender={(modal) => <div className="overflow-hidden rounded-lg bg-gray-900">{modal}</div>}
    >
      <div className="rounded-lg bg-gray-800 p-4 text-white">
        <Steps
          current={currentStep}
          className="custom-dark-steps mb-8 [&_.ant-steps-item-active_.ant-steps-item-icon]:border-blue-500! [&_.ant-steps-item-active_.ant-steps-item-icon]:bg-blue-600! [&_.ant-steps-item-active_.ant-steps-item-title]:text-white! [&_.ant-steps-item-finish_.ant-steps-item-icon]:border-blue-500! [&_.ant-steps-item-finish_.ant-steps-item-icon]:bg-[#0035c5]! [&_.ant-steps-item-finish_.ant-steps-item-title]:text-blue-400! [&_.ant-steps-item-icon]:border-gray-600! [&_.ant-steps-item-icon]:bg-gray-700! [&_.ant-steps-item-title]:text-gray-400! [&_.ant-steps-item-title::after]:bg-[#465266]!"
        >
          {steps.map((step) => (
            <Steps.Step key={step.title} title={step.title} />
          ))}
        </Steps>

        {submitError && (
          <div ref={submitErrorRef} role="alert" tabIndex={-1} className="mb-4 outline-none">
            <Alert message={submitError} type="error" showIcon />
          </div>
        )}

        <div className="step-content mb-8">{steps[currentStep].content}</div>

        <div className="mt-4 flex justify-between">
          {currentStep > 0 && (
            <Button
              htmlType="button"
              onClick={handlePrev}
              disabled={isLoading}
              className="border-gray-600 bg-gray-700 text-white hover:border-gray-500 hover:bg-gray-600 hover:text-white"
            >
              قبلی
            </Button>
          )}
          <div className="grow"></div>
          {currentStep < steps.length - 1 ? (
            <Button
              htmlType="button"
              type="primary"
              onClick={handleNext}
              disabled={isLoading}
              className="border-blue-700 bg-blue-600 hover:bg-blue-700"
            >
              بعدی
            </Button>
          ) : (
            <Button
              htmlType="button"
              type="primary"
              onClick={handleSubmit}
              loading={isSubmitting || isLoading}
              disabled={isSubmitting || isLoading}
              className="border-green-600 bg-green-600 hover:bg-green-700"
            >
              ثبت فاکتور
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default InvoiceModal;
