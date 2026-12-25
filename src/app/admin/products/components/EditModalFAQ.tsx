"use client";

import React, { useState, useEffect, useRef } from "react";
import { FaTrashAlt } from "react-icons/fa";

import { useApiFetch } from "@/hooks/useApiFetch";

type FAQItem = {
  question: string;
  answer: string;
};

type LocalFAQItem = FAQItem & { localId: number };

const toFAQPayload = (faqs: LocalFAQItem[]): FAQItem[] =>
  faqs.map(({ question, answer }) => ({ question, answer }));

type FAQApiResponse = {
  FAQsId: number;
  Title: string;
  Description: string;
};

type Props = {
  productId: number;
  setFaqs: (faqs: FAQItem[]) => void;
  onLoadedChange: (loaded: boolean) => void;
};

function validateField(field: string, value: string) {
  let error = "";
  if (field === "question") {
    if (!value.trim()) error = "سوال نمی‌تواند خالی باشد.";
    else if (value.length > 1000) error = "سوال نمی‌تواند بیشتر از ۱۰۰۰ کاراکتر باشد.";
  } else if (field === "answer") {
    if (!value.trim()) error = "پاسخ نمی‌تواند خالی باشد.";
    else if (value.length > 3000) error = "پاسخ نمی‌تواند بیشتر از ۳۰۰۰ کاراکتر باشد.";
  }
  return error;
}

const EditModalFAQ: React.FC<Props> = ({ productId, setFaqs, onLoadedChange }) => {
  const [localFaqs, setLocalFaqs] = useState<LocalFAQItem[]>([]);
  const hasFetched = useRef(false);
  const nextLocalId = useRef(0);
  const {
    data: faqsResponse,
    loading: isLoading,
    error,
    refetch,
  } = useApiFetch<FAQApiResponse[]>(productId ? `/api/faqs/product/${productId}` : null);
  const [localErrors, setLocalErrors] = useState<{ [key: string]: string }>({});
  const [touchedFields, setTouchedFields] = useState<{
    [key: string]: boolean;
  }>({});

  useEffect(() => {
    onLoadedChange(Array.isArray(faqsResponse) && !isLoading && !error);
  }, [error, faqsResponse, isLoading, onLoadedChange]);

  useEffect(() => {
    if (faqsResponse && !hasFetched.current) {
      hasFetched.current = true;
      const mappedFaqs = (Array.isArray(faqsResponse) ? faqsResponse : []).map(
        (faq: FAQApiResponse) => ({
          localId: nextLocalId.current++,
          question: faq.Title,
          answer: faq.Description,
        })
      );

      setLocalFaqs(mappedFaqs);
      setFaqs(toFAQPayload(mappedFaqs));
      const initialErrors: { [key: string]: string } = {};
      mappedFaqs.forEach((faq, index) => {
        initialErrors[`question-${index}`] = validateField("question", faq.question);
        initialErrors[`answer-${index}`] = validateField("answer", faq.answer);
      });
      setLocalErrors(initialErrors);
    }
  }, [faqsResponse, setFaqs]);

  // Helper to determine if we should show an error for a field
  const shouldShowError = (field: string, index: number): boolean => {
    const fieldKey = `${field}-${index}`;
    return touchedFields[fieldKey] && !!localErrors[fieldKey];
  };

  const handleFAQChange = (index: number, field: string, value: string) => {
    // Mark field as touched
    setTouchedFields((prev) => ({
      ...prev,
      [`${field}-${index}`]: true,
    }));

    // Validate field
    const error = validateField(field, value);
    setLocalErrors((prev) => ({ ...prev, [`${field}-${index}`]: error }));

    const updatedFAQs = [...localFaqs];
    updatedFAQs[index] = { ...updatedFAQs[index], [field]: value };
    setLocalFaqs(updatedFAQs);

    // Always update parent to ensure validation is triggered
    setFaqs(toFAQPayload(updatedFAQs));
  };

  const handleAddFAQ = () => {
    if (localFaqs.length < 12) {
      const newIndex = localFaqs.length;
      const updatedFAQs = [
        ...localFaqs,
        { localId: nextLocalId.current++, question: "", answer: "" },
      ];
      setLocalFaqs(updatedFAQs);
      setFaqs(toFAQPayload(updatedFAQs)); // Update parent's state

      // Add validation errors for the new empty fields
      setLocalErrors((prev) => ({
        ...prev,
        [`question-${newIndex}`]: "سوال نمی‌تواند خالی باشد.",
        [`answer-${newIndex}`]: "پاسخ نمی‌تواند خالی باشد.",
      }));

      // Mark new fields as untouched initially
      setTouchedFields((prev) => ({
        ...prev,
        [`question-${newIndex}`]: false,
        [`answer-${newIndex}`]: false,
      }));
    }
  };

  const handleRemoveFAQ = (index: number) => {
    const updatedFAQs = localFaqs.filter((_, i) => i !== index);
    setLocalFaqs(updatedFAQs);
    setFaqs(toFAQPayload(updatedFAQs)); // Update parent's state

    // Remove validation errors for the deleted fields
    const updatedErrors = { ...localErrors };
    delete updatedErrors[`question-${index}`];
    delete updatedErrors[`answer-${index}`];
    setLocalErrors(updatedErrors);

    // Update error keys for remaining items after the deleted index
    const newErrors = { ...updatedErrors };
    for (let i = index + 1; i < localFaqs.length; i++) {
      if (updatedErrors[`question-${i}`]) {
        newErrors[`question-${i - 1}`] = updatedErrors[`question-${i}`];
        delete newErrors[`question-${i}`];
      }
      if (updatedErrors[`answer-${i}`]) {
        newErrors[`answer-${i - 1}`] = updatedErrors[`answer-${i}`];
        delete newErrors[`answer-${i}`];
      }
    }
    setLocalErrors(newErrors);

    // Also update touched fields
    const updatedTouched = { ...touchedFields };
    delete updatedTouched[`question-${index}`];
    delete updatedTouched[`answer-${index}`];

    // Reindex touched fields
    const newTouched = { ...updatedTouched };
    for (let i = index + 1; i < localFaqs.length; i++) {
      if (updatedTouched[`question-${i}`] !== undefined) {
        newTouched[`question-${i - 1}`] = updatedTouched[`question-${i}`];
        delete newTouched[`question-${i}`];
      }
      if (updatedTouched[`answer-${i}`] !== undefined) {
        newTouched[`answer-${i - 1}`] = updatedTouched[`answer-${i}`];
        delete newTouched[`answer-${i}`];
      }
    }
    setTouchedFields(newTouched);
  };

  return (
    <div className="col-span-1 mb-5 border-b-4 border-b-gray-200 pb-5 sm:col-span-2">
      <div className="mb-4">
        <h3 className="text-lg font-semibold">سوالات متداول</h3>
      </div>

      {isLoading || (!faqsResponse && !error) ? (
        <div className="py-8 text-center">
          <div className="inline-block size-8 animate-spin rounded-full border-4 border-solid border-current border-e-transparent align-[-0.125em] text-blue-500 motion-reduce:animate-[spin_1.5s_linear_infinite]"></div>
          <p className="mt-2">در حال بارگذاری سوالات متداول...</p>
        </div>
      ) : error ? (
        <div
          className="flex flex-wrap items-center justify-center gap-3 py-8 text-sm text-red-300"
          role="alert"
        >
          <span>دریافت سوالات متداول ناموفق بود.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="underline underline-offset-2"
          >
            تلاش دوباره
          </button>
        </div>
      ) : (
        <>
          {localFaqs.length === 0 ? (
            <div className="mb-4 rounded-md bg-gray-800 py-8 text-center">
              <p className="mb-4 text-gray-400">
                هنوز هیچ سوال متداولی برای این محصول ثبت نشده است
              </p>
              <button
                type="button"
                onClick={handleAddFAQ}
                className="rounded-md bg-blue-600 px-4 py-2 text-white transition-colors hover:bg-blue-700"
              >
                افزودن اولین سوال
              </button>
            </div>
          ) : (
            <div className="mb-4 space-y-4">
              {localFaqs.map((faq, index) => (
                <div key={faq.localId} className="rounded-md bg-gray-800 p-4 shadow-md">
                  <div className="mb-3 flex items-center gap-4">
                    <div className="flex flex-1 flex-col">
                      <input
                        type="text"
                        value={faq.question}
                        onChange={(e) => handleFAQChange(index, "question", e.target.value)}
                        aria-label={`سوال ${index + 1}`}
                        className={`w-full rounded-md border bg-gray-700 p-2 ${
                          shouldShowError("question", index) ? "border-red-500" : "border-gray-600"
                        } text-white`}
                        placeholder={`سوال ${index + 1}`}
                      />
                      {shouldShowError("question", index) && (
                        <p className="mt-1 text-sm text-red-500">
                          {localErrors[`question-${index}`]}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveFAQ(index)}
                      aria-label="حذف سوال"
                      className="text-red-500 transition-colors hover:text-red-600"
                    >
                      <FaTrashAlt size={18} />
                    </button>
                  </div>
                  <div className="flex flex-col">
                    <textarea
                      value={faq.answer}
                      onChange={(e) => handleFAQChange(index, "answer", e.target.value)}
                      aria-label={`پاسخ ${index + 1}`}
                      className={`w-full rounded-md border bg-gray-700 p-2 ${
                        shouldShowError("answer", index) ? "border-red-500" : "border-gray-600"
                      } min-h-[100px] text-white`}
                      placeholder={`پاسخ ${index + 1}`}
                    />
                    {shouldShowError("answer", index) && (
                      <p className="mt-1 text-sm text-red-500">{localErrors[`answer-${index}`]}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {localFaqs.length > 0 && localFaqs.length < 12 && (
            <button
              type="button"
              onClick={handleAddFAQ}
              className="w-full rounded-md bg-blue-600 px-4 py-2 text-white transition-colors hover:bg-blue-700"
            >
              افزودن سوال جدید
            </button>
          )}
        </>
      )}
    </div>
  );
};

export default EditModalFAQ;
