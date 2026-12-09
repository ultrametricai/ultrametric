**Template notice.** This notice is not part of the document that follows. Ultrametric provides this template as is, without warranty. Ultrametric is not a law firm and is not a party to the document. The template is not legal, tax or accounting advice. Use it at your own risk and have qualified counsel review it before anyone signs it. Full disclaimer: https://github.com/ultrametricai/ultrametric/blob/main/open-documents/templates/DISCLAIMER.md

[[page-break]]

# Action by Written Consent of the Stockholders of {{companyName}}

The undersigned stockholders of {{companyName}}, a Delaware corporation (the "Company"), holding shares with not less than the minimum number of votes that would be necessary to take the following actions at a meeting at which all shares entitled to vote were present and voted, act by written consent without a meeting under Section 228 of the Delaware General Corporation Law, and adopt the following resolutions effective as of {{effectiveDate}}.

{{#if approvePlan}}## Approval of equity incentive plan

**Whereas,** the Board of Directors adopted the {{planName}} (the "Plan") on {{boardAdoptionDate}}, reserving {{planReserve}} shares of Common Stock for issuance under it.

**Resolved,** that the Plan is approved, including the maximum number of shares that may be issued under it as incentive stock options and the employees and other persons eligible to receive awards, for purposes of Section 422 of the Internal Revenue Code and Treas. Reg. § 1.422-3.

{{/if}}{{#if planIncreaseShares}}## Approval of increase to the plan reserve

**Whereas,** the Board of Directors approved an increase of {{planIncreaseShares}} shares in the number of shares of Common Stock reserved under the {{planName}}, to {{planReserveAfterIncrease}} shares in total.

**Resolved,** that the increase is approved, including for purposes of Section 422 of the Internal Revenue Code.

{{/if}}## General

This consent may be signed in counterparts and by electronic signature or transmission, and becomes effective when consents signed by the holders of the required number of shares are delivered to the Company under Section 228 of the Delaware General Corporation Law. {{#if unanimous}}All stockholders entitled to vote on these actions sign this consent.{{else}}The Company will give prompt notice of these actions to each stockholder entitled to vote on them who did not sign this consent, as Section 228(e) requires.{{/if}}

## Stockholders

{{#each stockholders as holder}}Signature: ______________________________

Name: {{holder.name}}

Shares held: {{holder.shares}} shares of {{holder.shareClass}}

Date: ______________________________

{{/each}}
