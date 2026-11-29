import { describe, expect, it } from "vitest";
import {
  apiErrorKey,
  checkAccountForm,
  homeFor,
  isValidJoinCode,
  isValidPin,
  isValidUsername,
  normalizeJoinCode,
} from "@/components/ui/account-checks";
import { activeBox, sanitizePin, toAsciiDigits } from "@/components/ui/pin-logic";

describe("username", () => {
  it("accepts 3-20 lowercase letters, digits, underscore", () => {
    for (const ok of ["raju", "abc", "ramesh_2", "a".repeat(20), " Raju "]) expect(isValidUsername(ok), ok).toBe(true);
    for (const bad of ["ab", "a".repeat(21), "ra ju", "raju!", "राजू", ""]) expect(isValidUsername(bad), bad).toBe(false);
  });
});

describe("PIN", () => {
  it("needs exactly 4 digits, native digits allowed", () => {
    expect(isValidPin("1234")).toBe(true);
    expect(isValidPin("१२३४")).toBe(true);
    expect(isValidPin("123")).toBe(false);
    expect(isValidPin("abcd")).toBe(false);
  });

  it("sanitizes typed and pasted text", () => {
    expect(sanitizePin("12-34")).toBe("1234");
    expect(sanitizePin(" 1 2 3 4 5")).toBe("1234");
    expect(sanitizePin("౧౨")).toBe("12");
    expect(toAsciiDigits("۴۵")).toBe("45");
  });

  it("rings the next empty box, or the last", () => {
    expect(activeBox("")).toBe(0);
    expect(activeBox("12")).toBe(2);
    expect(activeBox("1234")).toBe(3);
  });
});

describe("join code", () => {
  it("is 6 letters or digits, any case", () => {
    expect(normalizeJoinCode("demo 42")).toBe("DEMO42");
    expect(isValidJoinCode("demo42")).toBe(true);
    expect(isValidJoinCode("DEMO4")).toBe(false);
    expect(isValidJoinCode("DEMO4!")).toBe(false);
  });
});

describe("checkAccountForm", () => {
  it("returns no errors for good forms", () => {
    expect(checkAccountForm({ username: "raju", pin: "1111" }, "login")).toEqual({});
    expect(checkAccountForm({ name: "R", fleetName: "F", username: "ramesh", pin: "1234" }, "owner")).toEqual({});
    expect(checkAccountForm({ joinCode: "DEMO42", name: "R", username: "raju", pin: "1111" }, "driver")).toEqual({});
  });

  it("names each bad field", () => {
    expect(checkAccountForm({ username: "x", pin: "1" }, "owner")).toEqual({
      name: "err.nameRequired",
      fleetName: "err.fleetNameRequired",
      username: "err.usernameInvalid",
      pin: "err.pinInvalid",
    });
    expect(checkAccountForm({ joinCode: "x", name: "R", username: "raju", pin: "1111" }, "driver")).toEqual({
      joinCode: "err.joinCodeInvalid",
    });
  });
});

describe("API answers", () => {
  it("maps codes and statuses to messages", () => {
    expect(apiErrorKey(401, "wrong_pin")).toBe("err.wrongPin");
    expect(apiErrorKey(429, undefined)).toBe("err.locked");
    expect(apiErrorKey(409, "username_taken")).toBe("err.usernameTaken");
    expect(apiErrorKey(404, "bad_join_code")).toBe("err.joinCodeNotFound");
    expect(apiErrorKey(0, null)).toBe("err.network");
    expect(apiErrorKey(500, "x")).toBe("err.server");
  });

  it("sends owners and drivers home", () => {
    expect(homeFor("owner")).toBe("/owner");
    expect(homeFor("driver")).toBe("/driver");
  });
});
