**Template notice.** This document was generated from an open template. It is not legal advice. Have qualified counsel review it before anyone signs it.

# {{companyName}}

## Notice of Issuance of Uncertificated Shares

To: {{holderName}}

Date of notice: {{noticeDate}}

{{companyName}}, a Delaware corporation (the "Corporation"), gives this notice under Section 151(f) of the Delaware General Corporation Law. The Corporation has issued shares to you in uncertificated form. No stock certificate represents them; the Corporation's stock ledger is the record of your ownership.

- Registered holder: {{holderName}}
- Number of shares: {{shares}}
- Class{{#if series}} and series{{/if}}: {{shareClass}}{{#if series}}, {{series}}{{/if}}
{{#if parValue}}- Par value per share: {{parValue}}
{{/if}}- Date of issue: {{issueDate}}
{{#if ledgerEntryId}}- Stock ledger entry: {{ledgerEntryId}}
{{/if}}
## Statement of rights

{{#if multipleClasses}}The Corporation is authorized to issue more than one class or series of stock. The Corporation will furnish without charge to each stockholder who so requests the powers, designations, preferences, and relative, participating, optional, or other special rights of each class of stock or series thereof and the qualifications, limitations, or restrictions of such preferences and rights.{{else}}The Corporation has one class of stock outstanding. Its rights are set out in the Corporation's certificate of incorporation, a copy of which the Corporation will furnish without charge to each stockholder who so requests.{{/if}}

## Restrictions on transfer

{{#if legends}}The shares are subject to the following restrictions, which Section 202(a) of the Delaware General Corporation Law requires the Corporation to note in this notice:

{{#each legends as legend}}{{legend.text}}

{{/each}}{{else}}The Corporation has not imposed restrictions on the transfer or registration of transfer of these shares beyond those under applicable securities laws.{{/if}}

{{companyName}}

By: ______________________________

Name: {{companySignatoryName}}

Title: {{companySignatoryTitle}}
