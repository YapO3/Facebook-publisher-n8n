# Caption Recipe Handbook

## Purpose

`Caption Recipe` is the single editable instruction used to control the dynamic caption opening and the final caption layout. It is safe to copy to another AI, describe the desired change, and paste the returned complete Recipe back into the Publisher Settings page.

## Fixed system rules

The Publisher keeps these rules outside the editable Recipe:

- The video evidence stage only analyzes the uploaded video and its visible/spoken evidence.
- The final language is Malaysian Malay.
- The caption must not invent price, stock, loan approval, warranty, promotion, performance, delivery, contact or address facts that are not supported by the workflow evidence or fixed template data.
- Tags are restricted to the approved dictionary and transcript/OCR-supported evidence.
- Keep the three fixed bottom hashtags exactly: `#RHMOTO`, `#rhmotoripoh` and `#rhmotortuaran`.
- Actor contact values are selected and validated by the Publisher. Never invent a phone number, link or other contact information.
- Never paste API keys, passwords, tokens, cookies or browser-profile data into a Recipe.

## Required Recipe format

Use exactly these two headings and keep the template section after the style section:

```text
=== CAPTION STYLE ===
Describe the opening tone, structure, length and sales expression here.

=== CAPTION TEMPLATE ===
{{opening}}

Place the fixed caption layout, CTA and other approved text here.

{{tag}}

{{actor}}

{{actor_contact}}
```

## Allowed variables

- `{{opening}}` is required. The workflow generates it from the video evidence.
- `{{tag}}` is optional. If present, the workflow inserts only approved, evidence-supported tags. Legacy `{{tags}}` is also accepted.
- `{{actor}}` is optional and contains the recognized Actor's name.
- `{{actor_contact}}` is optional and contains the recognized Actor contact string, or safe generic contact text when no Actor is confirmed.

Do not create other `{{variables}}`. The Settings page rejects unknown variables instead of silently removing them. Keep `#RHMOTO`, `#rhmotoripoh` and `#rhmotortuaran` exactly as written.

## How to request a change from another AI

Copy the current Recipe together with the AI editing prompt below. Add a clear request such as:

```text
Make the caption shorter and more promotional. Keep Malaysian Malay. Keep {{tag}}, remove {{actor_contact}}, and keep the CTA at the end.
```

The external AI must return the complete replacement Recipe, not an explanation and not a Markdown code fence. Paste that complete result into the single `Caption Recipe` field and let the Publisher validate it before saving.

## Copy-ready AI editing prompt

```text
You are editing a Caption Recipe for a motorcycle dealership social-media caption workflow.

Return only one complete replacement Recipe using exactly these headings:
=== CAPTION STYLE ===
=== CAPTION TEMPLATE ===

Do not add an explanation, Markdown code fence, JSON, API key, password, token or external contact detail.

Preserve these fixed rules:
- The uploaded video and its transcript/OCR are the only evidence for dynamic claims.
- The final caption language is Malaysian Malay.
- Do not invent price, stock, loan approval, warranty, promotion, performance, delivery, contact or address facts.
- Keep the fixed bottom hashtags exactly: #RHMOTO, #rhmotoripoh and #rhmotortuaran.
- Keep {{opening}} in the template.
- Use {{tag}} only when the requested caption layout should display approved evidence-supported tags. Legacy `{{tags}}` remains supported.
- Use {{actor}} only when the requested caption layout should display the recognized Actor's name.
- Use {{actor_contact}} only when the requested caption layout should display the Publisher-managed Actor contact block.
- Do not create any other {{variables}}.

Current Caption Recipe:

{{CURRENT_CAPTION_RECIPE}}

Requested changes:

{{DESIRED_CHANGES}}

Return only the complete replacement Recipe.
```
