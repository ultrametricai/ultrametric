**Template notice.** This notice is not part of the document that follows. Ultrametric provides this template as is, without warranty. Ultrametric is not a law firm and is not a party to the document. The template is not legal, tax or accounting advice. Use it at your own risk and have qualified counsel review it before anyone signs it. Full disclaimer: https://github.com/ultrametricai/ultrametric/blob/main/open-documents/templates/DISCLAIMER.md

[[page-break]]

# Action by Unanimous Written Consent of the Board of Directors of {{companyName}}

The undersigned, being all of the members of the Board of Directors (the "Board") of {{companyName}}, a Delaware corporation (the "Company"), act by unanimous written consent without a meeting under Section 141(f) of the Delaware General Corporation Law and the Company's bylaws, and adopt the following resolutions effective as of {{effectiveDate}}.

{{#if adoptPlan}}## Adoption of equity incentive plan

**Resolved,** that the {{planName}} (the "Plan"), in the form presented to the Board, is adopted, and {{planReserve}} shares of the Company's Common Stock are reserved for issuance under the Plan.

**Resolved further,** that the officers are directed to submit the Plan to the Company's stockholders for approval within twelve months after the date of this consent, so that options granted under it may qualify as incentive stock options under Section 422 of the Internal Revenue Code.

{{/if}}{{#if planIncreaseShares}}## Increase of the equity incentive plan reserve

**Resolved,** that the number of shares of Common Stock reserved for issuance under the {{planName}} is increased by {{planIncreaseShares}} shares, to {{planReserveAfterIncrease}} shares in total, subject to stockholder approval where the Plan or Section 422 of the Internal Revenue Code requires it.

{{/if}}{{#if fmvPerShare}}## Determination of fair market value

**Whereas,** the Board has reviewed a valuation of the Company's Common Stock as of {{valuationDate}}{{#if valuationProvider}} prepared by {{valuationProvider}}{{/if}}, and has considered the factors listed in Treas. Reg. § 1.409A-1(b)(5)(iv)(B)(1).

**Resolved,** that the Board determines in good faith that the fair market value of one share of the Company's Common Stock is {{fmvPerShare}} as of {{valuationDate}}, and adopts that value for equity awards granted on or after the date of this consent until the Board determines otherwise or learns of information that materially affects the value.

{{/if}}{{#if optionGrants}}## Stock option grants

**Resolved,** that the Company grants the following options to purchase shares of Common Stock {{#if planName}}under the {{planName}}{{else}}under the Company's equity incentive plan{{/if}}, each with an exercise price per share not less than the fair market value of a share of Common Stock on the date of grant, as determined by the Board:

{{#each optionGrants as grant}}- {{grant.holderName}}: {{grant.shares}} shares, {{grant.optionType}}, exercise price {{grant.exercisePrice}} per share, vesting: {{grant.vestingSchedule}}
{{/each}}
**Resolved further,** that each option designated ISO is intended to qualify as an incentive stock option to the maximum extent permitted by Section 422 of the Internal Revenue Code, and any part that does not qualify is a nonstatutory stock option.

{{/if}}{{#if rsuAwards}}## Restricted stock unit awards

**Resolved,** that the Company grants the following restricted stock unit awards {{#if planName}}under the {{planName}}{{else}}under the Company's equity incentive plan{{/if}}, each unit representing the right to receive one share of Common Stock on vesting and settlement:

{{#each rsuAwards as award}}- {{award.holderName}}: {{award.units}} units, vesting: {{award.vestingSchedule}}
{{/each}}
{{/if}}{{#if stockIssuances}}## Issuance of stock

**Resolved,** that the Company issues the following shares, which, when issued against receipt of the stated consideration, will be duly authorized, validly issued, fully paid, and nonassessable. The Board determines that the consideration for each issuance is adequate and not less than the par value of the shares (8 Del. C. §§ 152 and 153):

{{#each stockIssuances as issue}}- {{issue.holderName}}: {{issue.shares}} shares of {{issue.shareClass}} at {{issue.pricePerShare}} per share
{{/each}}
{{/if}}{{#if safes}}## Financing by simple agreements for future equity

**Resolved,** that the Company is authorized to sell simple agreements for future equity ("SAFEs") on the following terms, and to reserve sufficient shares of its capital stock for issuance on their conversion:

{{#each safes as safe}}- {{safe.investorName}}: purchase amount {{safe.purchaseAmount}}, {{safe.valuationBasis}}{{#if safe.valuationCap}}, valuation cap {{safe.valuationCap}}{{/if}}{{#if safe.discountRate}}, discount rate {{safe.discountRate}}{{/if}}{{#if safe.mfn}}, most favored nation provision{{/if}}
{{/each}}
**Resolved further,** that the officers are authorized to offer and sell the SAFEs only to persons the Company reasonably believes are accredited investors, in reliance on an exemption from registration under the Securities Act of 1933, and to file any notice required under Regulation D and state securities laws.

{{/if}}## General authority

**Resolved,** that the officers of the Company are authorized to sign and deliver the agreements, notices, and filings, and to take the other actions, that they consider necessary to carry out these resolutions, including compliance with Rule 701 under the Securities Act of 1933 for compensatory issuances, and all such actions already taken are ratified.

This consent may be signed in counterparts and by electronic signature or transmission under Section 116 of the Delaware General Corporation Law. It is filed with the minutes of the proceedings of the Board.

## Directors

{{#each directors as director}}Signature: ______________________________

Name: {{director.name}}

Date: ______________________________

{{/each}}
