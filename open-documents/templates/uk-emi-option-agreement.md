**Template notice.** This notice is not part of the document that follows. Ultrametric provides this template as is, without warranty. Ultrametric is not a law firm and is not a party to the document. The template is not legal, tax or accounting advice. Use it at your own risk and have qualified counsel review it before anyone signs it. Full disclaimer: https://github.com/ultrametricai/ultrametric/blob/main/open-documents/templates/DISCLAIMER.md

This template has not been reviewed by a lawyer qualified in England and Wales.

[[page-break]]

# {{companyName}}

## EMI Option Agreement

This agreement is made on {{grantDate}} between {{companyName}}, a private company limited by shares registered in England and Wales with company number {{companyNumber}} (the "Company"), and {{employeeName}} (the "Employee").

**This option is granted under the provisions of Schedule 5 to the Income Tax (Earnings and Pensions) Act 2003 ("Schedule 5"). The Company intends it to be a qualifying option for the purposes of Enterprise Management Incentives.**

## Option terms

- Date of grant: {{grantDate}}
- Number of shares that may be acquired: {{shares}} {{shareClass}} (the "Option Shares")
- Exercise price per Option Share: £{{exercisePrice}}
- Vesting: {{vestingSchedule}}
- When the option may be exercised: {{#if exerciseTiming == "exit-only"}}only on or within the period stated in clause 4 after an Exit, and then only over Option Shares that have vested{{else}}at any time, over Option Shares that have vested, until the option lapses{{/if}}
- Performance conditions: {{#if performanceConditions}}{{performanceConditions}}{{else}}none{{/if}}
- Lapse date: {{expiryDate}}
{{#if planName}}- Plan: the option is granted under the rules of the {{planName}} (the "Plan"). If this agreement conflicts with the Plan, this agreement prevails to the extent needed for the option to meet Schedule 5. No condition in the Plan affecting the terms or extent of the Employee's entitlement applies unless this agreement sets it out.
{{/if}}
## Agreement

**1. Grant.** The Company grants the Employee an option to acquire the Option Shares at the exercise price, on the terms of this agreement. No payment is due for the grant.

**2. Option Shares.** The Option Shares form part of the ordinary share capital of the Company, are fully paid up when issued, and are not redeemable. They are subject to the Company's articles of association as amended from time to time.

**3. Vesting and conditions.** The option vests on the schedule above, provided the Employee remains an employee or director of the Company or a member of its group on each vesting date. Any performance conditions listed above must be met before the affected Option Shares vest, and the board decides in good faith whether they have been met.

**4. Exercise.** The Employee exercises the option by giving the Company a written notice of exercise, in the form the Company provides, stating the number of vested Option Shares to be acquired, together with payment of the total exercise price and any amount due under clause 7. The option may be exercised only for whole shares. {{#if exerciseTiming == "exit-only"}}"Exit" means a sale of all or substantially all of the issued shares or assets of the Company, or the admission of its shares to trading on a recognised investment exchange. The option may be exercised conditionally on, and within 30 days after, the board notifies the Employee of an Exit. {{/if}}The Company will allot or transfer the Option Shares within 30 days after a valid exercise.

**5. Lapse.** The option lapses on the earliest of: (a) the lapse date above; (b) the day before the 15th anniversary of the date of grant (the 10th anniversary where the employer company is a specified Northern Ireland company under paragraph 57F of Schedule 5); (c) {{leaverExerciseDays}} days after the Employee ceases to be an employee or director of the Company and its group, other than on death, for the part vested on that date (the unvested part lapses on cessation); (d) one year after the Employee's death; and (e) the Employee being declared bankrupt or attempting to transfer the option.

**6. No transfer.** The option is personal to the Employee. The Employee may not transfer, assign, or charge it. After the Employee's death, the Employee's personal representatives may exercise the vested part of the option within one year after the death, and not later.

**7. Tax.** The Employee is responsible for any income tax and employee National Insurance contributions arising on the option or the Option Shares. The Company may withhold those amounts from the Employee's pay, or require the Employee to pay them before the Option Shares are issued. The Employee has had the opportunity to take independent tax advice.

**8. Eligibility.** The Employee confirms that, on the date of grant: (a) the Employee is an employee of the Company or a qualifying subsidiary, and is required as an employee to spend on the business of the Company or, if it is a parent company, its group, an average of at least 25 hours a week or, if less, 75% of the Employee's working time (Schedule 5, paragraphs 25 to 27); and (b) neither the Employee nor any associate of the Employee, alone or together, has a material interest in the Company or, if it is a parent company, any member of its group, as paragraphs 28 to 33 of Schedule 5 define it (broadly, more than 30% of the ordinary share capital or, in a close company, of the assets available for distribution). The Employee will tell the Company promptly if either confirmation stops being true.

**9. Notification to HMRC.** The Company will give notice of this option, or ensure that the Employee's employer company gives it, to HM Revenue & Customs electronically on or before 6 July following the end of the tax year in which the option is granted, with the declaration Schedule 5 requires. The Employee will give the Company any information it needs for that notice.

**10. Limits.** The Company has checked that this grant keeps the Employee within the individual limit and the Company within the company limit on the value of shares under qualifying options in Schedule 5. To the extent that a limit in paragraphs 5 to 7 of Schedule 5 (including the three-year restriction in paragraph 6) prevents the option from being a qualifying option, it takes effect as a non-tax-advantaged option on the same terms.

**11. Adjustments.** If the Company's share capital is varied by capitalisation, rights issue, consolidation, sub-division, or reduction, the board may adjust the number of Option Shares and the exercise price in a way it considers fair, provided the adjustment does not cause the option to stop meeting Schedule 5.

**12. Employment.** The option does not form part of the Employee's contract of employment, and the Employee has no right to compensation for its loss on the end of employment for any reason.

**13. Law.** This agreement and any dispute arising from it are governed by the law of England and Wales, and the courts of England and Wales have exclusive jurisdiction. It may be signed electronically and in counterparts.

## Signatures

Signed for and on behalf of {{companyName}}

Signature: ______________________________

Name: {{companySignatoryName}}

Title: {{companySignatoryTitle}}

Signed by the Employee

Signature: ______________________________

Name: {{employeeName}}
