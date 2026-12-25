import axios from "axios";

// Define the state type for better type safety and structure
type State = {
  name: string;
  slug: string;
  keywords: string;
  categoryID: number | null;
  subCategoryID: string | null;
  available: boolean;
  price: number;
  discount: number;
  smallDesc: string;
  bannerImage: File | null;
  transparentImage: File | null;
  SEO_Title: string;
  SEO_Description: string;
  productBlog: string;
  features: string[];
  overviewDetails: number[];
  specs: { title: string; description: string }[];
  faqs: { question: string; answer: string }[];
};

export class IncompleteProductError extends Error {
  constructor(
    public readonly productId: number,
    public readonly originalError: unknown
  ) {
    super("Product was created but its remaining information could not be saved");
    this.name = "IncompleteProductError";
  }
}

export class ProductCreationUnconfirmedError extends Error {
  readonly creationUnconfirmed = true;
  constructor(public readonly originalError: unknown) {
    super(
      originalError instanceof Error
        ? originalError.message
        : "Product creation could not be confirmed"
    );
    this.name = "ProductCreationUnconfirmedError";
  }
}

// Utility function for retrying API requests
const retryRequest = async <T>(
  requestFn: () => Promise<T>,
  maxRetries = 3,
  delay = 1000
): Promise<T> => {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await requestFn();
    } catch (error) {
      lastError = error as Error;
      console.error(`Attempt ${attempt} failed | تلاش ${attempt} ناموفق بود:`, error);

      if (attempt < maxRetries) {
        // Wait with exponential backoff before retrying
        const waitTime = delay * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, waitTime));
      }
    }
  }

  throw lastError || new Error("All retry attempts failed | تمام تلاش‌های مجدد ناموفق بودند");
};

// Function to handle uploading images to S3
const ImageUploader = async (
  image: File | null,
  productId: number,
  productName: string,
  imageType: "banner" | "mini"
) => {
  if (!image || !productId || !productName) {
    return;
  }

  return await retryRequest(async () => {
    // Request a presigned URL for image upload
    const response = await axios.post("/api/s3/upload", {
      type: "productImage",
      folderName: productName,
      productId,
      contentType: image.type,
      imageType,
    });

    const { uploadUrl, key } = response.data;

    // Upload the image to the presigned URL
    await axios.put(uploadUrl, image, {
      headers: {
        "Content-Type": image.type,
      },
    });

    return key; // Return the image key for further use
  });
};

// Function to send features data to the API
const sendOverviews = async (ProductId: number, ProductName: string, Features: string[]) => {
  if (!Features.length) return; // Skip if no features are provided

  const payload = {
    ProductName,
    ProductId,
    Features, // Send the array of features
  };

  return await axios.post("/api/productOverview", payload);
};

// Function to send specifications data to the API
const sendSpecs = async (ProductId: number, Name: string, specs: State["specs"]) => {
  if (!specs || !specs.length) {
    return;
  } // Skip if no specs are provided

  try {
    const payload = specs.map((spec) => ({
      Name,
      Title: spec.title,
      Description: spec.description,
      ProductId,
      Available: true,
    }));

    return await axios.post("/api/specs", payload);
  } catch (error) {
    console.error("Error sending specs:", error);
    throw error; // Re-throw to handle in the main function
  }
};

// Function to send FAQs data to the API
const sendFaqs = async (productId: number, faqs: State["faqs"]) => {
  if (!faqs || !faqs.length) {
    return;
  } // Skip if no FAQs are provided

  try {
    const payload = faqs.map((faq) => ({
      Title: faq.question, // Maps to 'Title'
      Description: faq.answer, // Maps to 'Description'
      ProductId: productId,
      Available: true,
      FilesAddress: "", // Set as empty since it's not part of incoming data
    }));

    return await axios.post("/api/faqs", payload);
  } catch (error) {
    console.error("Error sending FAQs:", error);
    throw error; // Re-throw to handle in the main function
  }
};

// Function to send overview details to the API
const sendOverviewDetails = async (
  productId: number,
  productName: string,
  overviewDetailsIds: number[] // Adjusted to accept only selected IDs
) => {
  if (!overviewDetailsIds || !overviewDetailsIds.length) {
    return;
  } // Skip if no overview details are selected

  try {
    const payload = overviewDetailsIds.map((id) => ({
      ProductOverviewDetailsId: id,
      ProductName: productName,
      ProductId: productId,
    }));

    return await axios.post("/api/productOverviewDetails", payload);
  } catch (error) {
    console.error("Error sending overview details:", error);
    throw error; // Re-throw to handle in the main function
  }
};

// Main function to create a product and send all associated details
export const createProduct = async (
  state: State,
  setProgress: (p: number) => void,
  setCurrentStep: (s: number) => void
) => {
  let productId: number | undefined;
  let creationMayHaveSucceeded = false;
  try {
    setCurrentStep(1);
    setProgress(10);

    // Step 1: Create the product in the database
    const productPayload = {
      Type: state.name,
      Slug: state.slug,
      Description: state.keywords,
      CategoryId: state.categoryID,
      CategoryContentId: state.subCategoryID,
      Available: state.available,
      Price: state.price.toString(),
      Discount: state.discount.toString(),
      Name: state.smallDesc,
      SEO_Title: state.SEO_Title || state.name,
      SEO_Description: state.SEO_Description || state.smallDesc,
      productBlog: state.productBlog,
    };

    creationMayHaveSucceeded = true;
    let productResponse;
    try {
      productResponse = await axios.post("/api/admin/products/createNewProduct", productPayload);
    } catch (error) {
      if (
        axios.isAxiosError(error) &&
        error.response &&
        error.response.status >= 400 &&
        error.response.status < 500
      ) {
        creationMayHaveSucceeded = false;
      }
      throw error;
    }

    productId = productResponse.data.ProductId;

    if (!productId) {
      throw new Error("ساخت محصول ناموفق بود: شناسه محصول دریافت نشد");
    }
    setProgress(30);

    // Step 2: Upload images to S3
    setCurrentStep(2);
    const [img1, img2] = await Promise.all([
      ImageUploader(state.transparentImage, productId, state.slug, "mini"),
      ImageUploader(state.bannerImage, productId, state.slug, "banner"),
    ]);
    setProgress(50);

    // Step 3: Update the product with image keys
    await retryRequest(async () => {
      await axios.patch(`/api/admin/products/${productId}/updateImages`, {
        img1,
        img2,
      });
    });

    setCurrentStep(3);
    await sendOverviews(productId, state.name, state.features);
    setProgress(60);
    setCurrentStep(4);
    await sendOverviewDetails(productId, state.name, state.overviewDetails);
    setProgress(70);
    setCurrentStep(5);
    await sendSpecs(productId, state.name, state.specs);
    setProgress(80);
    setCurrentStep(6);
    await sendFaqs(productId, state.faqs);
    setProgress(90);

    setCurrentStep(7);
    setProgress(100);

    return productResponse.data;
  } catch (error) {
    console.error("خطا در ایجاد محصول:", error);
    if (productId) throw new IncompleteProductError(productId, error);
    if (creationMayHaveSucceeded) throw new ProductCreationUnconfirmedError(error);
    throw error; // Let the caller handle the error
  }
};
