export type InvoicePaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE';

export type InvoicePaymentMethod =
  | 'Cash'
  | 'UPI'
  | 'Bank Transfer'
  | 'Cheque'
  | 'Card'
  | 'Other';

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitRate: number;
  amount: number;
}

export interface InvoiceCustomerDetails {
  name: string;
  gstin?: string;
  phone?: string;
  email?: string;
  address?: string;
}

export interface InvoicePaymentRecord {
  id: string;
  amount: number;
  paymentDate: string; // YYYY-MM-DD
  paymentMethod: InvoicePaymentMethod;
  referenceNumber?: string;
  notes?: string;
  recordedAt: string; // ISO UTC
}

export interface InvoiceRecord {
  invoiceId: string;
  ownerId: string;
  lorryId: string;
  /** Optional link to TripService tripId for Trip-wise P&L revenue reconciliation */
  tripId?: string;
  invoiceNumber: string;
  customer: InvoiceCustomerDetails;
  invoiceDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  lineItems: InvoiceLineItem[];
  subtotal: number;
  tax: number;
  totalAmount: number;
  amountPaid: number;
  outstandingAmount: number;
  paymentStatus: InvoicePaymentStatus;
  paymentHistory: InvoicePaymentRecord[];
  notes?: string;
  isDemoSeed?: boolean;
  createdAt: string; // ISO UTC
  updatedAt: string; // ISO UTC
}

export interface CreateInvoiceInput {
  ownerId?: string;
  lorryId: string;
  tripId?: string;
  invoiceNumber: string;
  customer: InvoiceCustomerDetails;
  invoiceDate: string;
  dueDate: string;
  lineItems: Array<Omit<InvoiceLineItem, 'id' | 'amount'> & { id?: string; amount?: number }>;
  tax?: number;
  notes?: string;
}

export interface RecordInvoicePaymentInput {
  amount: number;
  paymentDate: string;
  paymentMethod: InvoicePaymentMethod;
  referenceNumber?: string;
  notes?: string;
}
