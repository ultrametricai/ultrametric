**Template notice.** This document was generated from an open template. It is not legal advice. Have qualified counsel review it before anyone signs it. **This template has not been reviewed by a lawyer qualified in England and Wales.**

# {{companyName}}

Company number {{companyNumber}}, a private company limited by shares registered in England and Wales (the "Company")

## Written resolution of the members

Circulation date: {{circulationDate}}

The directors of the Company propose the following resolutions as written resolutions under Chapter 2 of Part 13 of the Companies Act 2006. {{#if authorityMaxShares}}Resolution 1 is proposed as an ordinary resolution. {{/if}}{{#if disapplication}}Resolution 2 is proposed as a special resolution. {{/if}}

{{#if authorityMaxShares}}## Ordinary resolution

**1. Authority to allot.** That, for the purposes of section 551 of the Companies Act 2006, the directors are generally and unconditionally authorised to allot shares in the Company, and to grant rights to subscribe for or to convert any security into shares in the Company, up to a maximum of {{authorityMaxShares}} shares, this authority to expire on {{#if authorityExpiryDate}}{{authorityExpiryDate}} or, if earlier, {{/if}}the day before the fifth anniversary of the date this resolution is passed, save that the Company may before that date make an offer or agreement which would or might require shares to be allotted, or rights to be granted, after it expires, and the directors may allot shares or grant rights under that offer or agreement. This authority is in addition to any existing authority.

{{/if}}{{#if disapplication}}## Special resolution

**2. Disapplication of pre-emption rights.** That {{#if disapplication == "general (section 570)"}}under section 570 of the Companies Act 2006, the directors are given power to allot equity securities (as defined in section 560) under their general authority given for the purposes of section 551, as if section 561 did not apply to the allotment, this power to expire when that authority is revoked or would expire if not renewed; a renewal of that authority does not renew this power, which may be renewed only by special resolution, save that the Company may before it expires make an offer or agreement which would or might require equity securities to be allotted after it expires, and the directors may allot equity securities under that offer or agreement{{/if}}{{#if disapplication == "single class (section 569)"}}under section 569 of the Companies Act 2006, the directors are given power to allot equity securities (as defined in section 560) of the Company's only class of shares as if section 561 did not apply to the allotment{{/if}}{{#if disapplication == "specified allotment (section 571)"}}under section 571 of the Companies Act 2006, section 561 does not apply to {{#if specifiedAllotment}}the following allotment of equity securities: {{specifiedAllotment}}{{else}}the allotment of equity securities described in the directors' statement circulated with this resolution{{/if}}, this resolution to expire when the authority under section 551 for that allotment is revoked or would expire if not renewed, save that the Company may before it expires make an offer or agreement which would or might require equity securities to be allotted after it expires, and the directors may allot equity securities under that offer or agreement{{/if}}.

{{#if disapplication == "specified allotment (section 571)"}}### Directors' statement under section 571(6)

The directors recommend resolution 2. {{#if directorsStatement}}{{directorsStatement}}{{else}}Their written statement of the reasons for the recommendation, the amount to be paid to the Company for the equity securities, and their justification of that amount accompanies this resolution.{{/if}} This statement is sent to every eligible member with this resolution, as section 571(7) requires.

{{/if}}{{/if}}## Notes for members

1. To agree to the resolutions, sign and date this document and return it to the Company by hand, by post, or by email as a signed copy or with an electronic signature. If you do not agree to a resolution, mark it "not agreed" before signing; your signature then agrees to the other resolutions only. Once you have signified agreement you cannot revoke it.
2. The resolutions lapse if they are not passed by {{lapseDate}}. Agreement received after that date has no effect.
3. An ordinary resolution is passed when members representing more than half of the total voting rights of eligible members have agreed. A special resolution is passed when members representing at least 75% of those voting rights have agreed.
4. If you do not agree, you do not need to do anything. Silence is not agreement.
5. Once passed, a copy of each resolution is forwarded to the registrar of companies within 15 days after it is passed.

## Agreement of eligible members

The undersigned, being eligible members of the Company on the circulation date, agree to the resolutions above, except any resolution a member has marked as not agreed.

{{#each members as member}}Signature: ______________________________

Name: {{member.name}}

Shares held: {{member.shares}}

Date: ______________________________

{{/each}}
