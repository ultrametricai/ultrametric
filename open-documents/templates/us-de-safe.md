**Template notice.** This document was generated from an open template. It is not legal advice. Have qualified counsel review it before anyone signs it.

THIS INSTRUMENT AND ANY SECURITIES ISSUABLE ON ITS CONVERSION HAVE NOT BEEN REGISTERED UNDER THE SECURITIES ACT OF 1933, AS AMENDED (THE "SECURITIES ACT"), OR UNDER THE SECURITIES LAWS OF ANY STATE. THEY MAY NOT BE SOLD, PLEDGED, OR OTHERWISE TRANSFERRED EXCEPT UNDER AN EFFECTIVE REGISTRATION STATEMENT OR AN AVAILABLE EXEMPTION FROM REGISTRATION.

# {{companyName}}

## Simple Agreement for Future Equity ({{#if valuationBasis == "post-money"}}post-money{{else}}pre-money{{/if}} valuation)

- Investor: {{investorName}}
- Purchase Amount: {{purchaseAmount}}
- Date of issue: {{issueDate}}
{{#if variant == "cap"}}- {{#if valuationBasis == "post-money"}}Post-Money{{else}}Pre-Money{{/if}} Valuation Cap: {{valuationCap}}
- Discount Rate: none
{{/if}}{{#if variant == "discount"}}- Valuation Cap: none
- Discount Rate: {{discountRate}}
{{/if}}{{#if variant == "cap-and-discount"}}- {{#if valuationBasis == "post-money"}}Post-Money{{else}}Pre-Money{{/if}} Valuation Cap: {{valuationCap}}
- Discount Rate: {{discountRate}}
{{/if}}{{#if variant == "mfn"}}- Valuation Cap: none
- Discount Rate: none
- Most favored nation: Section 5 applies
{{/if}}
In exchange for the Investor's payment of the Purchase Amount on or about the date of issue, {{companyName}}, a Delaware corporation (the "Company"), grants the Investor the right to receive shares of the Company's capital stock, or cash, on the terms of this agreement (this "SAFE").

## 1. Conversion and payment events

**(a) Equity Financing.** If an Equity Financing occurs before this SAFE terminates, then at the initial closing of the Equity Financing this SAFE converts automatically into the number of shares of Conversion Stock equal to the Purchase Amount divided by the Conversion Price, rounded down to a whole share. The Investor will sign the agreements that the other purchasers in the Equity Financing sign, with terms no less favorable to the Investor than those given to the other purchasers, other than terms relating to the purchase price and to rights that apply only above a minimum investment amount.

**(b) Liquidity Event.** If a Liquidity Event occurs before this SAFE terminates, the Investor is entitled to receive, immediately before the Liquidity Event, {{#if variant == "mfn"}}a cash payment equal to the Purchase Amount{{else}}the greater of (i) a cash payment equal to the Purchase Amount (the "Cash-Out Amount") and (ii) the value of the number of shares of Common Stock equal to the Purchase Amount divided by the Liquidity Price, measured at the per-share consideration payable to holders of Common Stock in the Liquidity Event (the "Conversion Amount"). If the Conversion Amount is greater, the Company issues that number of shares of Common Stock to the Investor immediately before the Liquidity Event, and those shares participate in the Liquidity Event on the same terms as the other Common Stock; otherwise the Company pays the Cash-Out Amount{{/if}}. If the Company's available assets are not enough to pay the Investor and the holders of other SAFEs and other Parallel Securities in full, those assets are distributed among them pro rata in proportion to the full amounts they would otherwise receive.

**(c) Dissolution Event.** If a Dissolution Event occurs before this SAFE terminates, the Investor is entitled to receive a cash payment equal to the Purchase Amount immediately before the Dissolution Event. The Company's obligation under this subsection ranks junior to its indebtedness and creditor claims, equal with the Parallel Securities, and senior to payments on Common Stock. If the available assets are not enough to pay the Investor and the holders of Parallel Securities in full, they are distributed pro rata in proportion to the full amounts payable.

**(d) Termination.** This SAFE terminates when the Company issues the shares under Section 1(a) or makes the payment, or issues the shares, due under Section 1(b) or 1(c).

## 2. Definitions

"Capital Stock" means the Company's Common Stock and Preferred Stock.

"Conversion Stock" means Standard Preferred Stock if the Conversion Price equals the price per share of the Standard Preferred Stock, and otherwise Safe Preferred Stock.

"Conversion Price" means {{#if variant == "cap"}}the lower of the Cap Price and the price per share of the Standard Preferred Stock{{/if}}{{#if variant == "discount"}}the Discount Price{{/if}}{{#if variant == "cap-and-discount"}}the lower of the Cap Price and the Discount Price{{/if}}{{#if variant == "mfn"}}the price per share of the Standard Preferred Stock{{/if}}.

{{#if variant != "discount"}}{{#if variant != "mfn"}}"Cap Price" means the Valuation Cap divided by the Company Capitalization.

{{/if}}{{/if}}{{#if variant != "cap"}}{{#if variant != "mfn"}}"Discount Price" means the price per share of the Standard Preferred Stock multiplied by the difference between 100% and the Discount Rate.

{{/if}}{{/if}}"Company Capitalization" means, measured immediately before the initial closing of the Equity Financing and on an as-converted basis, the sum of: (i) all shares of Capital Stock issued and outstanding; (ii) all shares issuable on exercise or settlement of outstanding options, restricted stock units, and warrants, vested or unvested; (iii) all shares the Company has promised in writing to grant as equity awards but has not yet granted; {{#if valuationBasis == "post-money"}}(iv) all shares reserved and available for future grant under the Company's equity incentive plans, but counting an increase to the reserve made in connection with the Equity Financing only to the extent the promised awards in clause (iii) exceed the reserve before that increase; and (v) all shares issuable on conversion of this SAFE, the other SAFEs, and any convertible notes, each converting at its own conversion price.{{else}}and (iv) all shares reserved and available for future grant under the Company's equity incentive plans, including any increase to the reserve made in connection with the Equity Financing. It excludes shares issuable on conversion of this SAFE, the other SAFEs, and any convertible notes.{{/if}}

"Dissolution Event" means a voluntary termination of operations, a general assignment for the benefit of creditors, or any other liquidation, dissolution, or winding up of the Company, voluntary or involuntary, other than a Liquidity Event.

"Equity Financing" means a bona fide transaction or series of transactions with the principal purpose of raising capital, in which the Company issues and sells Preferred Stock at a fixed valuation.

"Liquidity Event" means (i) a Change of Control: a transaction or series of related transactions in which a person or group acquires beneficial ownership of more than 50% of the Company's outstanding voting securities, a merger or consolidation after which the Company's stockholders immediately before it hold less than 50% of the voting power of the surviving entity, or a sale, lease, or other disposition of all or substantially all of the Company's assets; (ii) the closing of the Company's first firm-commitment underwritten initial public offering of Common Stock; or (iii) the listing of Common Stock on a national securities exchange without an underwritten offering.

{{#if variant != "mfn"}}"Liquidity Price" means {{#if variant == "cap"}}the Valuation Cap divided by the Liquidity Capitalization{{/if}}{{#if variant == "discount"}}the per-share consideration payable to holders of Common Stock in the Liquidity Event multiplied by the difference between 100% and the Discount Rate{{/if}}{{#if variant == "cap-and-discount"}}the lower of (i) the Valuation Cap divided by the Liquidity Capitalization and (ii) the per-share consideration payable to holders of Common Stock in the Liquidity Event multiplied by the difference between 100% and the Discount Rate{{/if}}.{{#if variant != "discount"}} "Liquidity Capitalization" is calculated as of immediately before the Liquidity Event in the same way as the Company Capitalization{{#if valuationBasis == "post-money"}}, counting this SAFE and the other converting securities at their own Liquidity Prices and excluding unissued shares in the equity incentive plan reserve{{else}}, excluding this SAFE, the other SAFEs, convertible notes, and unissued shares in the equity incentive plan reserve{{/if}}.{{/if}}

{{/if}}"Parallel Securities" means other SAFEs and any other instruments whose holders are entitled to a return of their purchase price on a Liquidity Event or Dissolution Event on an equal footing with this SAFE, and, for Section 1(c) only, the liquidation preference of Preferred Stock.

"Safe Preferred Stock" means shares of a series of Preferred Stock with the same rights, privileges, preferences, seniority, liquidation multiple, and restrictions as the Standard Preferred Stock, except that the per-share liquidation preference and the initial price used for conversion and dividend calculations equal the Conversion Price.

"Standard Preferred Stock" means the shares of the series of Preferred Stock the Company issues to the investors who invest new money in the Equity Financing.

{{#if variant != "discount"}}{{#if variant != "mfn"}}"Valuation Cap" means the {{#if valuationBasis == "post-money"}}Post-Money{{else}}Pre-Money{{/if}} Valuation Cap stated above.

{{/if}}{{/if}}## 3. Company representations

(a) The Company is a corporation duly organized, validly existing, and in good standing under the laws of the State of Delaware, and has the power to own its property and carry on its business.

(b) The Company's signing, delivery, and performance of this SAFE are authorized by all necessary corporate action. This SAFE is a valid and binding obligation of the Company, enforceable against it in accordance with its terms, subject to bankruptcy, insolvency, and similar laws affecting creditors' rights generally and to general principles of equity.

(c) Performing this SAFE does not violate the Company's certificate of incorporation or bylaws, any material agreement of the Company, or any law applicable to the Company, and requires no consent or filing other than filings under applicable securities laws.

(d) The Company will reserve enough shares of Capital Stock to issue the shares due on conversion of this SAFE.

## 4. Investor representations

(a) The Investor has full legal capacity, power, and authority to sign and perform this SAFE, and this SAFE is a valid and binding obligation of the Investor.

(b) The Investor is an accredited investor as defined in Rule 501(a) of Regulation D under the Securities Act. The Investor understands that this SAFE and the shares issuable on its conversion are not registered under the Securities Act or any state securities law, are issued in reliance on exemptions from registration, and cannot be resold unless they are registered or an exemption is available.

(c) The Investor acquires this SAFE for the Investor's own account for investment, not with a view to distribution. The Investor can bear the economic risk of losing the full Purchase Amount, has had the opportunity to ask questions of the Company, and has relied on the Investor's own advisers for the legal, tax, and investment consequences of this SAFE.

{{#if variant == "mfn"}}## 5. Most favored nation

If, before this SAFE terminates, the Company issues SAFEs, convertible notes, or similar convertible instruments (other than instruments issued in an Equity Financing) with terms the Investor could reasonably consider more favorable than the terms of this SAFE, the Company will notify the Investor in writing within 15 days after the issuance and send a copy of those terms. The Investor may elect, by written notice to the Company within 30 days after receiving the Company's notice, to amend this SAFE to include those terms, and the Company will sign that amendment.

{{/if}}## {{#if variant == "mfn"}}6{{else}}5{{/if}}. General

(a) This SAFE does not entitle the Investor to vote, receive dividends, or exercise any other right of a stockholder until shares are issued under its terms.

(b) The Investor may not transfer this SAFE without the Company's prior written consent, except to an affiliate of the Investor. The Company may transfer this SAFE without the Investor's consent only to a successor in a reincorporation or similar change of domicile.

(c) This SAFE may be amended, and any of its terms waived, only by a writing signed by the Company and the Investor.

(d) Notices under this SAFE are in writing and are delivered personally, by email, or by nationally recognized courier to the addresses the parties give each other.

(e) The Company and the Investor intend to treat this SAFE as stock for United States federal and state income tax purposes, and will file their tax returns consistently with that treatment unless required otherwise by a final determination.

(f) If a court holds any term of this SAFE unenforceable, the other terms remain in effect.

(g) The laws of the State of Delaware govern this SAFE, without regard to conflict-of-law rules. This SAFE is the entire agreement between the parties on its subject matter. The parties may sign electronically and in counterparts.

## Signatures

{{companyName}}

By: ______________________________

Name: {{companySignatoryName}}

Title: {{companySignatoryTitle}}

Investor: {{investorName}}

By: ______________________________

Name: {{investorSignatoryName}}
{{#if investorSignatoryTitle}}
Title: {{investorSignatoryTitle}}
{{/if}}
