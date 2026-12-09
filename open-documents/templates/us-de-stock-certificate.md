**Template notice.** This notice is not part of the document that follows. Ultrametric provides this template as is, without warranty. Ultrametric is not a law firm and is not a party to the document. The template is not legal, tax or accounting advice. Use it at your own risk and have qualified counsel review it before anyone signs it. Full disclaimer: https://github.com/ultrametricai/ultrametric/blob/main/open-documents/templates/DISCLAIMER.md

[[page-break]]

# {{companyName}}

Incorporated under the laws of the State of Delaware

## Stock Certificate No. {{certificateNumber}}

This certifies that **{{holderName}}** is the registered holder of **{{shares}}** fully paid and nonassessable shares of {{shareClass}}{{#if parValue}}, par value {{parValue}} per share,{{/if}} of {{companyName}} (the "Corporation"), transferable only on the books of the Corporation by the holder in person or by a duly authorized attorney on surrender of this certificate properly endorsed.

Date of issue: {{issueDate}}

In witness, the Corporation has caused this certificate to be signed by two authorized officers (8 Del. C. § 158).

______________________________

{{officerOneName}}, {{officerOneTitle}}

______________________________

{{officerTwoName}}, {{officerTwoTitle}}

## Statement of rights

{{#if multipleClasses}}The Corporation is authorized to issue more than one class or series of stock. The Corporation will furnish without charge to each stockholder who so requests the powers, designations, preferences, and relative, participating, optional, or other special rights of each class of stock or series thereof and the qualifications, limitations, or restrictions of such preferences and rights (8 Del. C. § 151(f)).{{else}}The Corporation has one class of stock outstanding. Its rights are set out in the Corporation's certificate of incorporation, a copy of which the Corporation will furnish without charge to each stockholder who so requests.{{/if}}

## Legends

{{#each legends as legend}}{{legend.text}}

{{/each}}
