# Document lifecycle

## Baseline (Phase 0)

1. An authenticated owner creates an IN_PROGRESS draft from an APPROVED template.
2. Questionnaire values and optional clause selections are saved separately.
3. `validateDraft()` returns deterministic errors/warnings and a suggested status;
   it does not persist the status. The existing generate route does not itself
   invoke validation.
4. `assembleAgreement()` loads live clauses/answers, interpolates placeholders,
   and builds clause objects plus full text including signature names/dates.
5. Generation creates version/file metadata and sets the draft to GENERATED.
6. Downloads currently reassemble live content; historical text is not preserved.
7. A separate review request can be pending/accepted/completed/rejected without
   updating the draft status. Signing/finalization is not implemented.

## Phase 1 target and compatibility decision

Generation will assemble once and store complete JSON/text, SHA-256 hash,
template/version identity, generation time and generating user in DocumentVersion.
Version downloads and the new version-content API must read only that snapshot.
The live draft preview remains an editable preview, not a historical version.

Legacy versions have no historical content. The additive migration must leave
their snapshot columns null. They must return an explicit snapshot-unavailable
response; rendering current content as an old version would falsify history.
Users can explicitly generate a new snapshot-backed version. A reconstructed
legacy snapshot cannot truthfully be labeled the original historical content.

The immutability promise covers legal content, fields, metadata and citations.
PDF byte-for-byte stability across future PDFKit/font upgrades is a different
requirement and would require retained PDF bytes or a pinned rendering environment.
Existing draft deletion/cascading deletion remains unchanged; retention policy is
outside Phase 1.
