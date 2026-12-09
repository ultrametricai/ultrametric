**Template notice.** This notice is not part of the document that follows. Ultrametric provides this template as is, without warranty. Ultrametric is not a law firm and is not a party to the document. The template is not legal, tax or accounting advice. Use it at your own risk and have qualified counsel review it before anyone signs it. Full disclaimer: https://github.com/ultrametricai/ultrametric/blob/main/open-documents/templates/DISCLAIMER.md

This template has not been reviewed by a lawyer qualified in England and Wales.

[[page-break]]

# {{companyName}}

Company number {{companyNumber}}, a private company limited by shares registered in England and Wales (the "Company")

{{#if form == "minutes"}}## Minutes of a meeting of the board of directors

Held on {{effectiveDate}}{{#if meetingPlace}} at {{meetingPlace}}{{/if}}.

Present: the directors who sign below. {{#if chairName}}{{chairName}} chaired the meeting. {{/if}}A quorum was present. Each director declared the nature and extent of any interest in the matters below as the Companies Act 2006 and the articles require, and took part in the decisions only as the articles permit.

The board resolved as follows.
{{else}}## Written resolution of the board of directors

The undersigned, being all the directors of the Company who would have been entitled to vote on these matters at a board meeting, and who would have formed a quorum at that meeting, take the following decisions by written resolution under the Company's articles of association (article 8 of the model articles for private companies, or the equivalent article), effective as of {{effectiveDate}}. Each director has declared the nature and extent of any interest in these matters as the Companies Act 2006 and the articles require.
{{/if}}
## Authority to allot

**Noted** that the directors may allot the shares and grant the rights below {{#if allotmentAuthority == "section 550"}}under section 550 of the Companies Act 2006, the Company being a private company with only one class of shares, the shares being of that class, and its articles not prohibiting the allotment{{/if}}{{#if allotmentAuthority == "section 551 articles"}}under an authority in the Company's articles given for the purposes of section 551 of the Companies Act 2006, which states the maximum amount of shares and has not expired{{/if}}{{#if allotmentAuthority == "section 551 resolution"}}under an authority given for the purposes of section 551 of the Companies Act 2006 by ordinary resolution of the members{{#if authorityResolutionDate}} passed on {{authorityResolutionDate}}{{/if}}, which states the maximum amount of shares and has not expired{{/if}}{{#if allotmentAuthority == "employees' share scheme"}}without a section 551 authority, the shares being allotted, and the rights granted, under an employees' share scheme (Companies Act 2006 section 549(2)){{/if}}{{#if allotmentAuthority == "exercise of existing rights"}}without a new authority, the shares being allotted on the exercise of existing rights to subscribe for shares that were granted with authority (Companies Act 2006 section 549(3)){{/if}}.

## Pre-emption

**Noted** that {{#if preEmption == "disapplied by articles"}}the statutory right of pre-emption in section 561 of the Companies Act 2006 does not apply to these allotments and grants because the articles exclude or disapply it{{/if}}{{#if preEmption == "disapplied by special resolution"}}the statutory right of pre-emption in section 561 of the Companies Act 2006 has been disapplied for these allotments and grants by special resolution of the members{{#if disapplicationResolutionDate}} passed on {{disapplicationResolutionDate}}{{/if}} under section 569, 570, or 571, and that resolution remains in force{{/if}}{{#if preEmption == "offered to existing shareholders"}}the equity securities were first offered to the holders of ordinary shares in proportion to their holdings, on the same or more favourable terms, under sections 561 and 562 of the Companies Act 2006 (at least 14 days for acceptance), and the offer period has expired or every offer has been accepted or refused{{/if}}{{#if preEmption == "employees' share scheme"}}section 561 of the Companies Act 2006 does not apply, because the securities are to be held under or allotted pursuant to an employees' share scheme (section 566){{/if}}{{#if preEmption == "non-cash consideration"}}section 561(1) of the Companies Act 2006 does not apply, because the shares are to be paid up wholly or partly otherwise than in cash (section 565){{/if}}{{#if preEmption == "exercise of existing rights"}}section 561 of the Companies Act 2006 does not apply, because the shares are allotted pursuant to existing rights to subscribe for or convert into shares, which is not an allotment of equity securities (section 560(2)(b)){{/if}}{{#if preEmption == "not equity securities"}}section 561 of the Companies Act 2006 does not apply, because the shares carry a right to participate, as respects dividends and capital, only up to a specified amount in a distribution and so are not equity securities (section 560(1)){{/if}}.

{{#if allotments}}## Allotment of shares

**Resolved** that, conditional on receipt of the subscription price in full, the Company allots the following shares, credited as fully paid, each at a price not less than its nominal value:

{{#each allotments as allotment}}- {{allotment.allotteeName}}: {{allotment.shares}} {{allotment.shareClass}} at £{{allotment.pricePerShare}} per share
{{/each}}
**Resolved** that, for each allotment, the Company: (a) enters the allottee in the register of members as soon as practicable and in any event within two months after the allotment (Companies Act 2006 section 554); (b) completes and has ready for delivery a share certificate within two months after the allotment, executed in accordance with section 44 and the articles (section 769); and (c) delivers to the registrar of companies a return of allotment on form SH01, with a statement of capital, within one month after the allotment (section 555).

{{/if}}{{#if optionGrants}}## Grant of options

**Resolved** that the Company grants the following options to subscribe for shares, on the terms of the option agreements in the form presented to the directors, each with an exercise price not less than the nominal value of a share:

{{#each optionGrants as grant}}- {{grant.holderName}}: {{grant.shares}} {{grant.shareClass}} at an exercise price of £{{grant.exercisePrice}} per share, {{#if grant.optionType == "EMI"}}as an Enterprise Management Incentives option under Schedule 5 to the Income Tax (Earnings and Pensions) Act 2003{{else}}as a non-tax-advantaged option{{/if}}{{#if grant.vestingSchedule}}, vesting: {{grant.vestingSchedule}}{{/if}}
{{/each}}
**Resolved** that, for each option granted as an Enterprise Management Incentives option, the Company gives, or ensures that the employer company gives, notice of the option to HM Revenue & Customs electronically on or before 6 July following the end of the tax year in which it is granted, with the declaration by a director or the secretary that Schedule 5 paragraph 44 requires.

{{/if}}## Filings and general authority

**Resolved** that, where the authority to allot or the disapplication of pre-emption rights was given by resolution of the members, a copy of each such resolution has been or will be delivered to the registrar within 15 days after it was passed (Companies Act 2006 sections 29, 30, and 551(9)).

**Resolved** that any director{{#if hasSecretary}} or the secretary{{/if}} may sign the documents, update the statutory registers, and make the filings needed to carry out these decisions.

{{#if form == "minutes"}}There being no further business, the meeting closed. These minutes are kept for at least ten years from the date of the meeting (Companies Act 2006 section 248).
{{else}}This resolution may be signed in counterparts and electronically.
{{/if}}
## Directors

{{#each directors as director}}Signature: ______________________________

Name: {{director.name}}

Date: ______________________________

{{/each}}
