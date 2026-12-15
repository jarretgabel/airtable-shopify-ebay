import { describe, expect, it } from 'vitest';
import {
  buildIntakeCurl,
  buildIntakeFields,
  buildIntakeRequestBody,
  createDefaultIntakeTestForm,
  createIntakeTestItem,
} from '@/services/intakeApiTest';

describe('intake API test form', () => {
  it('maps seller fields and items onto JotForm question names by slot', () => {
    const form = createDefaultIntakeTestForm();
    form.seller.phone = ' 555-0100 ';
    form.seller.mailingListOptIn = true;
    form.items = [
      createIntakeTestItem({ brand: 'McIntosh', model: 'MC275', pictureUrls: 'https://a.example.com/1.jpg\n\n https://a.example.com/2.jpg ' }),
      createIntakeTestItem({ brand: 'Marantz', model: '2270', exposureTo: 'No' }),
    ];

    expect(buildIntakeFields(form)).toEqual({
      name: 'Intake API Test',
      email: 'intake-test@example.com',
      typeA19: '555-0100',
      joinOur: 'Yes',
      brand243: 'McIntosh',
      model244: 'MC275',
      pictures249: ['https://a.example.com/1.jpg', 'https://a.example.com/2.jpg'],
      brand234: 'Marantz',
      model235: '2270',
      exposureTo239: 'No',
    });
  });

  it('only sends submissionId when one is entered', () => {
    const form = createDefaultIntakeTestForm();
    expect(buildIntakeRequestBody(form)).not.toHaveProperty('submissionId');
    form.submissionId = '  retry-test-01 ';
    expect(buildIntakeRequestBody(form).submissionId).toBe('retry-test-01');
  });

  it('builds a curl command for the public endpoint with quotes escaped', () => {
    const curl = buildIntakeCurl({ fields: { name: "Pat O'Neil" } }, 'https://app.example.com');
    expect(curl).toContain('https://app.example.com/api/intake/submissions');
    expect(curl).toContain('$INTAKE_API_KEY');
    expect(curl).toContain(`Pat O'\\''Neil`);
  });
});
