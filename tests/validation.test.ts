import { describe, expect, it } from "vitest";
import { contactSchema, toContactRecord } from "@/features/contacts/schemas";
import { signUpSchema } from "@/features/auth/schemas";
import { escapeLike } from "@/lib/utils";

describe("contact validation", () => {
  it("requires a first name", () => {
    const result = contactSchema.safeParse({ firstName: "  ", lastName: "", email: "", phone: "", company: "", source: "" });
    expect(result.success).toBe(false);
  });

  it("accepts an empty optional email but rejects a malformed one", () => {
    const base = { firstName: "Ada", lastName: "", phone: "", company: "", source: "" };
    expect(contactSchema.safeParse({ ...base, email: "" }).success).toBe(true);
    expect(contactSchema.safeParse({ ...base, email: "not-an-email" }).success).toBe(false);
  });

  it("normalizes empty strings to null and lowercases email for storage", () => {
    const record = toContactRecord({
      firstName: "Ada",
      lastName: "",
      email: "Ada@Example.COM",
      phone: "",
      company: "Analytical Engines",
      source: "",
    });
    expect(record).toEqual({
      firstName: "Ada",
      lastName: null,
      email: "ada@example.com",
      phone: null,
      company: "Analytical Engines",
      source: null,
    });
  });
});

describe("auth validation", () => {
  const valid = {
    name: "Owner",
    organizationName: "Acme Co",
    email: "owner@acme.test",
    password: "long-enough-password",
  };

  it("accepts valid sign-up input", () => {
    expect(signUpSchema.safeParse(valid).success).toBe(true);
  });

  it("enforces a minimum password length of 10", () => {
    expect(signUpSchema.safeParse({ ...valid, password: "short" }).success).toBe(false);
  });
});

describe("escapeLike", () => {
  it("escapes LIKE wildcards and the escape character", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
  });
});
