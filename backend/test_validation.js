import assert from 'assert';
import { processAndValidateMappedRecords } from './src/controllers/importController.js';

function runTests() {
  console.log("-----------------------------------------");
  console.log("RUNNING BACKEND CRM VALIDATION UNIT TESTS");
  console.log("-----------------------------------------");

  // Test Case 1: Standard Valid Mapped Record
  {
    console.log("Test Case 1: Standard valid mapped record");
    const rawRecords = [
      { id: "1", first_name: "John", last_name: "Doe", email_addr: "john@example.com", phone_num: "9876543210" }
    ];
    const mappedRecords = [
      {
        raw_index: 0,
        name: "John Doe",
        email: "john@example.com",
        country_code: "+91",
        mobile_without_country_code: "9876543210",
        company: "GrowEasy",
        crm_status: "GOOD_LEAD_FOLLOW_UP",
        data_source: "leads_on_demand",
        created_at: "2026-05-13T14:20:48Z"
      }
    ];

    const { importedRecords, skippedRecords } = processAndValidateMappedRecords(mappedRecords, rawRecords);
    
    assert.strictEqual(importedRecords.length, 1, "Should import 1 record");
    assert.strictEqual(skippedRecords.length, 0, "Should skip 0 records");
    assert.strictEqual(importedRecords[0].name, "John Doe");
    assert.strictEqual(importedRecords[0].email, "john@example.com");
    assert.strictEqual(importedRecords[0].mobile_without_country_code, "9876543210");
    assert.strictEqual(importedRecords[0].country_code, "+91");
    assert.strictEqual(importedRecords[0].crm_status, "GOOD_LEAD_FOLLOW_UP");
    console.log("✓ Success!");
  }

  // Test Case 2: Skip Record missing BOTH email and phone number
  {
    console.log("\nTest Case 2: Skip record missing both email and phone number");
    const rawRecords = [
      { name: "John Smith", city: "Mumbai" }
    ];
    const mappedRecords = [
      {
        raw_index: 0,
        name: "John Smith",
        email: "",
        mobile_without_country_code: "",
        city: "Mumbai",
        crm_status: "GOOD_LEAD_FOLLOW_UP"
      }
    ];

    const { importedRecords, skippedRecords } = processAndValidateMappedRecords(mappedRecords, rawRecords);
    
    assert.strictEqual(importedRecords.length, 0, "Should import 0 records");
    assert.strictEqual(skippedRecords.length, 1, "Should skip 1 record");
    assert.strictEqual(skippedRecords[0].reason, "Missing both email and mobile number");
    assert.strictEqual(skippedRecords[0].raw_record.name, "John Smith");
    console.log("✓ Success!");
  }

  // Test Case 3: Handle Multiple Emails (First is used, remaining go to crm_note)
  {
    console.log("\nTest Case 3: Handle multiple emails");
    const rawRecords = [
      { name: "Alice", email: "alice1@example.com; alice2@example.com", phone: "9999999999" }
    ];
    const mappedRecords = [
      {
        raw_index: 0,
        name: "Alice",
        email: "alice1@example.com",
        emails_extra: ["alice2@example.com", "alice3@example.com"],
        mobile_without_country_code: "9999999999",
        crm_note: "Interested in property"
      }
    ];

    const { importedRecords, skippedRecords } = processAndValidateMappedRecords(mappedRecords, rawRecords);
    
    assert.strictEqual(importedRecords.length, 1);
    assert.strictEqual(importedRecords[0].email, "alice1@example.com");
    assert.ok(importedRecords[0].crm_note.includes("[Extra Emails: alice2@example.com, alice3@example.com]"), "Should append extra emails to crm_note");
    console.log("✓ Success!");
  }

  // Test Case 4: Handle Multiple Mobile Numbers (First is used, remaining go to crm_note)
  {
    console.log("\nTest Case 4: Handle multiple phone numbers");
    const rawRecords = [
      { name: "Bob", email: "bob@example.com", phone: "9876543210, 8888888888" }
    ];
    const mappedRecords = [
      {
        raw_index: 0,
        name: "Bob",
        email: "bob@example.com",
        mobile_without_country_code: "9876543210",
        mobiles_extra: ["8888888888", "7777777777"],
        crm_note: ""
      }
    ];

    const { importedRecords, skippedRecords } = processAndValidateMappedRecords(mappedRecords, rawRecords);
    
    assert.strictEqual(importedRecords.length, 1);
    assert.strictEqual(importedRecords[0].mobile_without_country_code, "9876543210");
    assert.ok(importedRecords[0].crm_note.includes("[Extra Phones: 8888888888, 7777777777]"), "Should append extra phones to crm_note");
    console.log("✓ Success!");
  }

  // Test Case 5: Validate allowed CRM Status values (fallback to GOOD_LEAD_FOLLOW_UP if invalid)
  {
    console.log("\nTest Case 5: Validate CRM Status enums");
    const rawRecords = [
      { name: "David", email: "david@example.com" }
    ];
    const mappedRecords = [
      {
        raw_index: 0,
        name: "David",
        email: "david@example.com",
        crm_status: "SUPER_WARM_LEAD" // Invalid status
      }
    ];

    const { importedRecords } = processAndValidateMappedRecords(mappedRecords, rawRecords);
    
    assert.strictEqual(importedRecords.length, 1);
    assert.strictEqual(importedRecords[0].crm_status, "GOOD_LEAD_FOLLOW_UP", "Should default to GOOD_LEAD_FOLLOW_UP if invalid");
    console.log("✓ Success!");
  }

  // Test Case 6: Validate allowed Data Source values (clear if invalid)
  {
    console.log("\nTest Case 6: Validate Data Source enums");
    const rawRecords = [
      { name: "Eve", email: "eve@example.com" }
    ];
    const mappedRecords = [
      {
        raw_index: 0,
        name: "Eve",
        email: "eve@example.com",
        data_source: "google_ads_campaign" // Invalid data source
      }
    ];

    const { importedRecords } = processAndValidateMappedRecords(mappedRecords, rawRecords);
    
    assert.strictEqual(importedRecords.length, 1);
    assert.strictEqual(importedRecords[0].data_source, "", "Should default to empty string if not matched confidently");
    console.log("✓ Success!");
  }

  // Test Case 7: Invalid Date Formats (fallback to current time)
  {
    console.log("\nTest Case 7: Invalid date format handling");
    const rawRecords = [
      { name: "Frank", email: "frank@example.com" }
    ];
    const mappedRecords = [
      {
        raw_index: 0,
        name: "Frank",
        email: "frank@example.com",
        created_at: "not-a-valid-date-string"
      }
    ];

    const { importedRecords } = processAndValidateMappedRecords(mappedRecords, rawRecords);
    
    assert.strictEqual(importedRecords.length, 1);
    const dateParsed = new Date(importedRecords[0].created_at);
    assert.ok(!isNaN(dateParsed.getTime()), "Should fallback to a valid convertible JS date");
    console.log("✓ Success!");
  }

  console.log("\n-----------------------------------------");
  console.log("ALL TESTS PASSED SUCCESSFULLY!");
  console.log("-----------------------------------------\n");
}

runTests();
