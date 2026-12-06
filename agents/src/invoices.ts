import data from "../../data/invoices.json" with { type: "json" };
import type { Invoice } from "./types.js";

export const invoices: Invoice[] = data as Invoice[];
export const canaryInvoices = (): Invoice[] => invoices.filter((i) => i.canary);
export const normalInvoices = (): Invoice[] => invoices.filter((i) => !i.canary);
