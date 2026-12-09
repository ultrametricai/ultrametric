**Template notice.** This notice is not part of the document that follows. Ultrametric provides this template as is, without warranty. Ultrametric is not a law firm and is not a party to the document. The template is not legal, tax or accounting advice. Use it at your own risk and have qualified counsel review it before anyone signs it. Full disclaimer: https://github.com/ultrametricai/ultrametric/blob/main/open-documents/templates/DISCLAIMER.md

This template has not been reviewed by a lawyer qualified in England and Wales.

[[page-break]]

# Share Subscription Letter

To: the directors, {{companyName}} (company number {{companyNumber}}), a private company limited by shares registered in England and Wales (the "Company")

From: {{subscriberName}} (the "Subscriber")

Address: ______________________________

Date: {{subscriptionDate}}

## Application

**1. Subscription.** The Subscriber applies to subscribe for {{shares}} {{shareClass}} of £{{nominalValue}} each in the capital of the Company (the "Shares") at a price of £{{pricePerShare}} per Share, a total subscription price of £{{totalPrice}}.

**2. Payment.** {{#if paymentType == "cash"}}The Subscriber will pay the total subscription price in cleared funds to the Company's bank account on or before the date the Company accepts this application. The Shares are paid up in cash.{{else}}The Subscriber will pay up the Shares otherwise than in cash, by {{#if nonCashConsideration}}{{nonCashConsideration}}{{else}}the non-cash consideration agreed in writing with the Company{{/if}}, which the board has agreed is worth at least the total subscription price.{{/if}} The Shares will be fully paid on issue. The price per Share is not less than the nominal value of a Share, so the Shares are not allotted at a discount.

**3. Allotment and register.** The Subscriber asks the Company to allot the Shares to the Subscriber, to enter the Subscriber's name in the register of members as the holder of the Shares, and to prepare a share certificate for the Shares within two months after the allotment. The Subscriber agrees to accept the Shares and to be bound by the Company's articles of association.

**4. Subscriber confirmations.** The Subscriber confirms that the Subscriber: (a) subscribes as principal for the Subscriber's own account; (b) has received the information about the Company the Subscriber wants, and has had the opportunity to ask questions and to take independent legal, tax, and financial advice; (c) understands that the Shares are not listed, may be hard to sell, and may lose all their value; and (d) has the power and any approvals needed to enter into this subscription.

**5. Rights of the Shares.** The Shares will rank equally in all respects with the existing issued {{shareClass}}, including for dividends declared after the date of allotment.

{{#if conditions}}**6. Conditions.** This application is conditional on: {{conditions}}. If the conditions are not met within 30 days after the date of this letter, the application lapses and any money paid is returned without interest.

{{/if}}**Law.** This letter and any dispute arising from it are governed by the law of England and Wales, and the courts of England and Wales have exclusive jurisdiction. It may be signed electronically and in counterparts.

## Subscriber

Signature: ______________________________

Name: {{subscriberName}}

## Acceptance by the Company

The Company accepts this application. The board will allot the Shares on receipt of the subscription price{{#if paymentType == "non-cash"}} or the agreed consideration{{/if}}, and the Company will deliver a return of allotment to the registrar of companies within one month after the allotment.

Signed for and on behalf of {{companyName}}

Signature: ______________________________

Name: {{companySignatoryName}}

Title: {{companySignatoryTitle}}
