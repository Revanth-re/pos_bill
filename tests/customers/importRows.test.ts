import { describe, it, expect } from "vitest";
import { parseCustomerRows, cleanPhone } from "@/lib/customers/importRows";

describe("parseCustomerRows", () => {
  it("phone optional, cleans numbers, skips repeats", () => {
    const r = parseCustomerRows(
      [
        ["Name *", "Mobile number", "Address"],
        ["Ravi", "+91 98765 43210", "Ameerpet"],
        ["Sita", "", ""],
        ["Anil", 9123456789, ""],
        ["Bad", "12345", ""],
        ["Ravi K", "9876543210", ""],
        ["", "9000000000", ""],
        ["Old", "9988776655", ""],
      ],
      [{ name: "Old", phone: "+919988776655" }]
    );
    if ("error" in r) throw new Error(r.error);
    expect(r.ready).toEqual([
      { name: "Ravi", phone: "9876543210", address: "Ameerpet" },
      { name: "Sita" },
      { name: "Anil", phone: "9123456789" },
    ]);
    expect(r.issues.map((i) => i.error)).toEqual([
      '"{v}" is not a 10-digit mobile number',
      "Already in your customers, skipped",
      "Name is empty",
      "Already in your customers, skipped",
    ]);
  });
  it("cleanPhone", () => {
    expect(cleanPhone("09876543210")).toBe("9876543210");
    expect(cleanPhone("5876543210")).toBeNull();
  });
});
