import axios from "axios";

interface Invoice {
  products: { ProductId: number; Quantity: number; Price?: number; Discount?: number }[];
  TotalAmount: number;
}

type UserType = {
  userId: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
};

// Add new invoice
export const addNewInvoice = async (invoice: Invoice, user: UserType | null) => {
  try {
    const totalAmount = invoice.products.reduce((total, product) => {
      const unitPrice = product.Price ?? 0;
      const discount = product.Discount ?? 0;
      return total + Math.max(0, unitPrice - discount) * product.Quantity;
    }, 0);

    const res = await axios.post("/api/invoice", {
      Fullname: `${user?.firstName} ${user?.lastName}`,
      Phonenumber: user?.phoneNumber,
      TotalAmount: totalAmount,
      Products: invoice.products,
      UserId: user?.userId,
    });
    return res.data; // Return the data instead of the whole response
  } catch (error: unknown) {
    // Handle error and check for AxiosError structure
    if (axios.isAxiosError(error)) {
      throw new Error(
        error.response?.data?.error || error.response?.data?.message || "Error adding invoice"
      );
    } else if (error instanceof Error) {
      throw new Error(error.message || "Unknown error occurred while adding invoice");
    }
    throw new Error("Unknown error occurred while adding invoice");
  }
};

// Get user invoices
export const getUserInvoices = async () => {
  try {
    const res = await axios.get("/api/invoice");
    // Debug the response to see the structure

    // Validate Invoice_Details structure in each invoice
    if (Array.isArray(res.data)) {
      res.data.forEach(
        (invoice: { Invoice_Details?: { Invoice_Details?: unknown }[] }, index: number) => {
          if (!invoice.Invoice_Details || !Array.isArray(invoice.Invoice_Details)) {
            console.warn(`Invoice at index ${index} has invalid Invoice_Details`, invoice);
          } else {
            invoice.Invoice_Details.forEach(
              (detail: { Invoice_Details?: unknown }, detailIndex: number) => {
                if (!detail.Invoice_Details) {
                  console.warn(
                    `Detail at index ${detailIndex} in invoice ${index} is missing Invoice_Details ID`,
                    detail
                  );
                }
              }
            );
          }
        }
      );
    }

    return res.data;
  } catch (error: unknown) {
    // Handle error and check for AxiosError structure
    if (axios.isAxiosError(error)) {
      throw new Error(
        error.response?.data?.error || error.response?.data?.message || "Error fetching invoices"
      );
    } else if (error instanceof Error) {
      throw new Error(error.message || "Unknown error occurred while fetching invoices");
    }
    throw new Error("Unknown error occurred while fetching invoices");
  }
};

// Check user invoice by GUID
export const checkUserInvoice = async (guid: string) => {
  try {
    const res = await axios.patch("/api/invoice", {
      FactorGuid: guid,
    });
    return res.data; // Return the data instead of the whole response
  } catch (error: unknown) {
    // Handle error and check for AxiosError structure
    if (axios.isAxiosError(error)) {
      throw new Error(
        error.response?.data?.error || error.response?.data?.message || "Error checking invoice"
      );
    } else if (error instanceof Error) {
      throw new Error(error.message || "Unknown error occurred while checking invoice");
    }
    throw new Error("Unknown error occurred while checking invoice");
  }
};
