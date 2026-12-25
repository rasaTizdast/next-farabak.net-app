import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("react-hot-toast", () => ({
  default: { success: vi.fn(), error: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("react-icons/fi", () => ({
  FiChevronDown: () => <span>▼</span>,
  FiChevronUp: () => <span>▲</span>,
  FiPlus: () => <span>+</span>,
}));

vi.mock("react-icons/io", () => ({
  IoIosClose: () => <span data-testid="close-icon">✕</span>,
}));

vi.mock("../newProductModal/steps/BaseDetailsStep", async () => {
  const { useNewProductWizard } = await import("../newProductModal/NewProductWizardContext");
  const BaseDetailsStep = () => {
    const { actions } = useNewProductWizard();
    return (
      <div data-testid="base-details">
        BaseDetailsStep
        <button
          type="button"
          onClick={() => {
            actions.setField("name", "Test product");
            actions.setField("slug", "test-product");
            actions.setField("smallDesc", "Description");
            actions.setField("SEO_Title", "Title");
            actions.setField("SEO_Description", "Description");
            actions.setField("keywords", "test");
            actions.setField("categoryID", 1);
            actions.setField("subCategoryID", "10");
            actions.setField("bannerImage", new File(["x"], "banner.jpg"));
            actions.setField("transparentImage", new File(["x"], "mini.png"));
            actions.setFeatures(["feature"]);
          }}
        >
          Fill valid data
        </button>
        <button type="button" onClick={() => actions.setModalVisible(true)}>
          Start pending creation
        </button>
      </div>
    );
  };
  return { default: BaseDetailsStep, BaseDetailsStep };
});

vi.mock("../newProductModal/steps/ProductOverviewStep", () => ({
  default: () => <div data-testid="product-overview">ProductOverviewStep</div>,
  ProductOverviewStep: () => <div data-testid="product-overview">ProductOverviewStep</div>,
}));

vi.mock("../newProductModal/steps/OverviewDetailsStep", async () => {
  const { useNewProductWizard } = await import("../newProductModal/NewProductWizardContext");
  const MockOverviewDetailsStep = () => {
    const { actions, showOverviewDetailsModal } = useNewProductWizard();
    return (
      <div data-testid="overview-details-modal-wrapper">
        <button type="button" onClick={() => actions.setShowOverviewDetailsModal(true)}>
          ساخت توضیحات محصول جدید
        </button>
        {showOverviewDetailsModal && (
          <div data-testid="overview-details-modal">
            <button type="button" onClick={() => actions.setShowOverviewDetailsModal(false)}>
              close overview
            </button>
          </div>
        )}
      </div>
    );
  };
  return {
    default: MockOverviewDetailsStep,
    OverviewDetailsStep: MockOverviewDetailsStep,
  };
});

vi.mock("../newProductModal/steps/ProductBlogStep", () => ({
  default: () => <div data-testid="product-blog">ProductBlogStep</div>,
  ProductBlogStep: () => <div data-testid="product-blog">ProductBlogStep</div>,
}));

vi.mock("../newProductModal/steps/SpecsStep", () => ({
  default: () => <div data-testid="specs">SpecsStep</div>,
  SpecsStep: () => <div data-testid="specs">SpecsStep</div>,
}));

vi.mock("../newProductModal/steps/FAQsStep", () => ({
  default: () => <div data-testid="faq">FAQsStep</div>,
  FAQsStep: () => <div data-testid="faq">FAQsStep</div>,
}));

vi.mock("../newProductModal/steps/PreviewStep", () => ({
  default: () => <div data-testid="preview">PreviewStep</div>,
  PreviewStep: () => <div data-testid="preview">PreviewStep</div>,
}));

vi.mock("../newProductModalComponents/ProgressModal", () => ({
  default: ({ progress, currentStep }: any) => (
    <div data-testid="progress-modal">
      {progress}% - step {currentStep}
    </div>
  ),
}));

vi.mock("../NewOverviewDetailsModal", () => ({
  default: ({ onClose }: any) => (
    <div data-testid="overview-details-modal">
      <button onClick={onClose}>close overview</button>
    </div>
  ),
}));

vi.mock("../../utils/createProduct", () => ({
  createProduct: vi.fn().mockResolvedValue(undefined),
}));

import { createProduct } from "../../utils/createProduct";
import NewProductModal from "../newProductModal/NewProductWizard";

const mockCategories = [
  {
    CategoryID: 1,
    Name: "Electronics",
    Available: true,
    Subcategories: [{ CategoryContentId: 10, Name: "Phones" }],
  },
];

describe("NewProductModal", () => {
  const mockSetShowNewProductModal = vi.fn();
  const mockRefetchProducts = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("keeps the wizard open during creation when Escape, backdrop or close is used", () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    fireEvent.click(screen.getByText("Start pending creation"));
    const closeButton = screen.getByLabelText("بستن");
    expect(closeButton).toBeDisabled();
    fireEvent.click(closeButton);
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("dialog", { name: "محصول جدید" }).parentElement!);
    expect(mockSetShowNewProductModal).not.toHaveBeenCalled();
  });

  it("renders the modal with heading", () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    expect(screen.getByText("محصول جدید")).toBeInTheDocument();
  });

  it("renders all section toggle buttons", () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    expect(screen.getByText("جزئیات پایه")).toBeInTheDocument();
    expect(screen.getByText("بررسی محصول")).toBeInTheDocument();
    expect(screen.getByText("توضیحات محصول")).toBeInTheDocument();
    expect(screen.getByText("مقاله محصول")).toBeInTheDocument();
    expect(screen.getByText("مشخصات")).toBeInTheDocument();
    expect(screen.getByText("سوالات متداول")).toBeInTheDocument();
  });

  it("renders submit button", () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    expect(screen.getByText("ایجاد محصول")).toBeInTheDocument();
  });

  it("calls setShowNewProductModal(false) when close is clicked", () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    fireEvent.click(screen.getByLabelText("بستن"));
    expect(mockSetShowNewProductModal).toHaveBeenCalledWith(false);
  });

  it("toggles base details section open/closed", () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    // baseDetails starts closed, click to open
    fireEvent.click(screen.getByText("جزئیات پایه"));
    expect(screen.getByTestId("base-details")).toBeInTheDocument();
  });

  it("toggles product overview section", () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    fireEvent.click(screen.getByText("بررسی محصول"));
    expect(screen.getByTestId("product-overview")).toBeInTheDocument();
  });

  it("toggles specs section", () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    fireEvent.click(screen.getByText("مشخصات"));
    expect(screen.getByTestId("specs")).toBeInTheDocument();
  });

  it("toggles FAQ section", () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    fireEvent.click(screen.getByText("سوالات متداول"));
    expect(screen.getByTestId("faq")).toBeInTheDocument();
  });

  it("toggles product blog section", () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    fireEvent.click(screen.getByText("مقاله محصول"));
    expect(screen.getByTestId("product-blog")).toBeInTheDocument();
  });

  it("opens overview details section with button", () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    // Open overview details section first
    fireEvent.click(screen.getByText("توضیحات محصول"));
    // Click the create new overview details button
    fireEvent.click(screen.getByText("ساخت توضیحات محصول جدید"));
    expect(screen.getByTestId("overview-details-modal")).toBeInTheDocument();
  });

  it("submit button is rendered enabled so validation can run on click", () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    const submitBtn = screen.getByTestId("create-product-button");
    expect(submitBtn).toBeInTheDocument();
    expect(submitBtn).not.toBeDisabled();
  });

  it("shows validation errors after submitting an empty form", async () => {
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    const form = document.getElementById("new-product-form");
    expect(form).not.toBeNull();
    fireEvent.submit(form!);

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByText("فرم دارای خطا است. لطفا تمامی موارد خطا را اصلاح کنید.")
    ).toBeInTheDocument();
    expect((await import("react-hot-toast")).toast.error).toHaveBeenCalledWith(
      "لطفاً تمام خطاها را برطرف کنید."
    );
  });

  it("keeps the draft and prevents duplicate creation when a partially saved product is reported", async () => {
    vi.mocked(createProduct).mockRejectedValueOnce(
      Object.assign(new Error("incomplete"), { productId: 999 })
    );
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    fireEvent.click(screen.getByText("Fill valid data"));
    fireEvent.submit(document.getElementById("new-product-form")!);
    expect(await screen.findByText(/999/)).toBeInTheDocument();
    expect(screen.getByTestId("create-product-button")).toBeDisabled();
    fireEvent.submit(document.getElementById("new-product-form")!);
    expect(createProduct).toHaveBeenCalledTimes(1);
    expect(mockRefetchProducts).toHaveBeenCalled();
    expect(mockSetShowNewProductModal).not.toHaveBeenCalled();
  });

  it("blocks another submit when product creation could not be confirmed", async () => {
    vi.mocked(createProduct).mockRejectedValueOnce(
      Object.assign(new Error("unknown"), { creationUnconfirmed: true })
    );
    render(
      <NewProductModal
        setShowNewProductModal={mockSetShowNewProductModal}
        refetchProducts={mockRefetchProducts}
        categories={mockCategories}
      />
    );
    fireEvent.click(screen.getByText("Fill valid data"));
    fireEvent.submit(document.getElementById("new-product-form")!);
    expect(await screen.findByText(/وضعیت ایجاد محصول مشخص نیست/)).toBeInTheDocument();
    expect(screen.getByTestId("create-product-button")).toBeDisabled();
    fireEvent.submit(document.getElementById("new-product-form")!);
    expect(createProduct).toHaveBeenCalledTimes(1);
    expect(mockRefetchProducts).toHaveBeenCalled();
  });
});
