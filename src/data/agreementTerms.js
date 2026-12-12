// Listing agreement wording, kept free of server-only imports so the signing
// step in the wizard can render exactly the clauses the server records.
//
// The clauses come from the GETOWNERINFO listing forms and are worded per
// category (see agreementTermsFor in listingForms.js). Bumping the version
// keeps previously signed records pointing at the text actually agreed to.

import { AGREEMENT_VERSION, agreementTermsFor } from "./listingForms.js";

export { AGREEMENT_VERSION, agreementTermsFor };

// Generic wording, for anything that has no category to word it by.
export const AGREEMENT_TERMS = {
  A: agreementTermsFor(null, "A"),
  B: agreementTermsFor(null, "B"),
};
