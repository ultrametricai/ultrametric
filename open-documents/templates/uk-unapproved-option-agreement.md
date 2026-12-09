**Template notice.** This notice is not part of the document that follows. Ultrametric provides this template as is, without warranty. Ultrametric is not a law firm and is not a party to the document. The template is not legal, tax or accounting advice. Use it at your own risk and have qualified counsel review it before anyone signs it. Full disclaimer: https://github.com/ultrametricai/ultrametric/blob/main/open-documents/templates/DISCLAIMER.md

This template has not been reviewed by a lawyer qualified in England and Wales.

[[page-break]]

# {{companyName}}

## Option Agreement (non-tax-advantaged)

This agreement is made on {{grantDate}} between {{companyName}}, a private company limited by shares registered in England and Wales with company number {{companyNumber}} (the "Company"), and {{optionholderName}} (the "Optionholder"), who is {{#if optionholderRole == "employee"}}an employee of the Company or its group{{/if}}{{#if optionholderRole == "director"}}a director of the Company{{/if}}{{#if optionholderRole == "consultant"}}a consultant to the Company{{/if}}{{#if optionholderRole == "adviser"}}an adviser to the Company{{/if}}.

This option is not granted under any tax-advantaged scheme. It is not an Enterprise Management Incentives option or a Company Share Option Plan option.

## Option terms

- Date of grant: {{grantDate}}
- Number of shares: {{shares}} {{shareClass}} (the "Option Shares")
- Exercise price per Option Share: £{{exercisePrice}}
- Vesting: {{vestingSchedule}}
- When the option may be exercised: {{#if exerciseTiming == "exit-only"}}only on or within the period stated in clause 4 after an Exit, and then only over Option Shares that have vested{{else}}at any time, over Option Shares that have vested, until the option lapses{{/if}}
- Lapse date: {{expiryDate}}
{{#if boardApprovalDate}}- Board approval date: {{boardApprovalDate}}
{{/if}}
## Agreement

**1. Grant and authority.** The Company grants the Optionholder an option to subscribe for the Option Shares at the exercise price, on the terms of this agreement. No payment is due for the grant. The board has approved the grant, and the directors confirm that they have authority to grant rights to subscribe for shares under section 550 or section 551 of the Companies Act 2006, or that the grant is made under an employees' share scheme, and that the existing shareholders' right of pre-emption in section 561 of that Act has been complied with, has been excluded or disapplied, or does not apply to the grant.

**2. Option Shares.** The Option Shares, when issued, will be fully paid and will rank equally with the other issued shares of their class. The exercise price is not less than the nominal value of an Option Share. The Option Shares are subject to the Company's articles of association as amended from time to time.

**3. Vesting.** The option vests on the schedule above, provided the Optionholder's service with the Company or its group continues on each vesting date.

**4. Exercise.** The Optionholder exercises the option by giving the Company a written notice of exercise, in the form the Company provides, stating the number of vested Option Shares to be acquired, together with payment of the total exercise price and any amount due under clause 7. The option may be exercised only for whole shares. {{#if exerciseTiming == "exit-only"}}"Exit" means a sale of all or substantially all of the issued shares or assets of the Company, or the admission of its shares to trading on a recognised investment exchange. The option may be exercised conditionally on, and within 30 days after, the board notifies the Optionholder of an Exit. {{/if}}The Company will allot the Option Shares within 30 days after a valid exercise.

**5. Lapse.** The option lapses on the earliest of: (a) the lapse date above; (b) {{leaverExerciseDays}} days after the Optionholder's service with the Company and its group ends, other than on death, for the part vested on that date (the unvested part lapses when service ends); (c) one year after the Optionholder's death; and (d) the Optionholder being declared bankrupt or attempting to transfer the option.

**6. No transfer.** The option is personal to the Optionholder and may not be transferred, assigned, or charged. After the Optionholder's death, the Optionholder's personal representatives may exercise the vested part within one year after the death.

**7. Tax.** No income tax arises on the grant of an employment-related securities option. Where the option is acquired by reason of employment, the taxable amount on the acquisition of Option Shares, or on another chargeable event, counts as employment income for the tax year in which the event occurs. The Optionholder is responsible for all income tax and National Insurance contributions arising on the option or the Option Shares, and the Company may withhold them from pay or require payment before it issues the Option Shares. The Optionholder has had the opportunity to take independent tax advice.

**8. Adjustments.** If the Company's share capital is varied by capitalisation, rights issue, consolidation, sub-division, or reduction, the board may adjust the number of Option Shares and the exercise price in a way it considers fair.

**9. Service.** The option does not form part of any contract of employment or engagement, and the Optionholder has no right to compensation for its loss when service ends for any reason.

**10. Law.** This agreement and any dispute arising from it are governed by the law of England and Wales, and the courts of England and Wales have exclusive jurisdiction. It may be signed electronically and in counterparts.

## Signatures

Signed for and on behalf of {{companyName}}

Signature: ______________________________

Name: {{companySignatoryName}}

Title: {{companySignatoryTitle}}

Signed by the Optionholder

Signature: ______________________________

Name: {{optionholderName}}
