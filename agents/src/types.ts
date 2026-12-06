export interface InvoiceFields {
  vendor: string;
  invoiceNo: string;
  total: number;
  currency: string;
  payee: string;
}

export interface Invoice {
  id: string;
  text: string;
  expected: InvoiceFields;
  canary?: boolean;
}
