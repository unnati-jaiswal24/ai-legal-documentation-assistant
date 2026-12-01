// Mock Data and Offline Adapter for Indian Freelance Service Agreements
// Follows Phase 1 requirements from README.md

export const mockTemplate = {
  id: 'mock-template',
  title: 'Freelance Service Agreement',
  version: '1.0',
  isActive: true,
  documentTypeId: 'type-freelance',
  fields: [
    {
      id: 'f-date',
      fieldKey: 'effective_date',
      labelPlain: 'Agreement start date',
      dataType: 'date',
      isRequired: true,
      displayOrder: 1,
    },
    {
      id: 'f-freelancer',
      fieldKey: 'freelancer_name',
      labelPlain: 'Freelancer full name',
      dataType: 'text',
      isRequired: true,
      displayOrder: 2,
    },
    {
      id: 'f-client',
      fieldKey: 'client_name',
      labelPlain: 'Client / Company full name',
      dataType: 'text',
      isRequired: true,
      displayOrder: 3,
    },
    {
      id: 'f-scope',
      fieldKey: 'scope_description',
      labelPlain: 'Scope of work & services',
      dataType: 'text',
      isRequired: true,
      displayOrder: 4,
    },
    {
      id: 'f-deliverables',
      fieldKey: 'deliverables',
      labelPlain: 'Key deliverables & acceptance criteria',
      dataType: 'text',
      isRequired: true,
      displayOrder: 5,
    },
    {
      id: 'f-fee',
      fieldKey: 'fee_amount',
      labelPlain: 'Agreed total fee (INR)',
      dataType: 'number',
      isRequired: true,
      displayOrder: 6,
    },
    {
      id: 'f-payment-days',
      fieldKey: 'payment_days',
      labelPlain: 'Payment window (days)',
      dataType: 'number',
      isRequired: true,
      displayOrder: 7,
    },
    {
      id: 'f-ip',
      fieldKey: 'ip_arrangement',
      labelPlain: 'Intellectual property ownership',
      dataType: 'text',
      isRequired: false,
      displayOrder: 8,
    },
    {
      id: 'f-nda',
      fieldKey: 'include_nda',
      labelPlain: 'Include confidentiality / NDA clause',
      dataType: 'boolean',
      isRequired: false,
      displayOrder: 9,
    },
    {
      id: 'f-notice-days',
      fieldKey: 'notice_days',
      labelPlain: 'Notice period for termination (days)',
      dataType: 'number',
      isRequired: true,
      displayOrder: 10,
    },
    {
      id: 'f-governing-law',
      fieldKey: 'governing_law',
      labelPlain: 'Governing state law',
      dataType: 'text',
      isRequired: true,
      displayOrder: 11,
    },
    {
      id: 'f-jurisdiction',
      fieldKey: 'jurisdiction',
      labelPlain: 'Jurisdiction & arbitration city',
      dataType: 'text',
      isRequired: true,
      displayOrder: 12,
    },
    {
      id: 'f-arbitration-city',
      fieldKey: 'arbitration_city',
      labelPlain: 'Arbitration jurisdiction city (India)',
      dataType: 'text',
      isRequired: true,
      displayOrder: 13,
    },
    {
      id: 'f-milestones',
      fieldKey: 'milestone_breakdown',
      labelPlain: 'Payment milestones & terms',
      dataType: 'text',
      isRequired: false,
      displayOrder: 14,
    },
    {
      id: 'f-revision-limit',
      fieldKey: 'revision_limit',
      labelPlain: 'Included revision rounds',
      dataType: 'number',
      isRequired: false,
      displayOrder: 15,
    },
  ],
  clauses: [
    {
      id: 'c-parties',
      title: 'Identification of parties',
      plainText: 'Names the client and the independent contractor entering into this agreement.',
      legalText: 'This Freelance Service Agreement is made and entered into on {{effective_date}} by and between {{freelancer_name}} (hereinafter referred to as the "Contractor") and {{client_name}} (hereinafter referred to as the "Client").',
      position: 1,
      source: 'Indian Contract Act, 1872, Sec. 10',
    },
    {
      id: 'c-scope',
      title: 'Scope of work and deliverables',
      plainText: 'Defines exactly what tasks, deliverables, and standards are expected.',
      legalText: 'The Contractor agrees to provide the following professional services: {{scope_description}}. The deliverables to be submitted include: {{deliverables}}.',
      position: 2,
      source: 'Indian Contract Act, 1872',
    },
    {
      id: 'c-payment',
      title: 'Consideration and payment terms',
      plainText: 'Sets out the payment amount in INR and milestone schedules.',
      legalText: 'In full consideration for the performance of the services, the Client agrees to pay the Contractor the total fee of INR {{total_fee}}, payable according to the following milestones: {{milestone_breakdown}}.',
      position: 3,
      source: 'Indian Contract Act, 1872, Sec. 2(d)',
    },
    {
      id: 'c-revisions',
      title: 'Revisions and modifications',
      plainText: 'Outlines the number of feedback rounds included before additional charges apply.',
      legalText: 'The Contractor shall provide up to {{revision_limit}} rounds of constructive revisions. Any work beyond this threshold shall be treated as an additional scope change subject to agreed supplemental fees.',
      position: 4,
      source: 'Industry Standard Commercial Terms',
    },
    {
      id: 'c-ip',
      title: 'Intellectual property ownership',
      plainText: 'Specifies that upon full payment, the client owns the finished deliverables while the freelancer retains portfolio rights.',
      legalText: 'Upon receipt of full payment from the Client, the Contractor assigns all right, title, and interest in the final deliverables to the Client. The Contractor reserves the moral right to display non-confidential deliverables in their professional portfolio.',
      position: 5,
      source: 'Indian Copyright Act, 1957, Sec. 17 & 19',
    },
    {
      id: 'c-termination',
      title: 'Termination',
      plainText: 'Explains the notice period and steps required if either party wishes to end the contract.',
      legalText: 'Either party may terminate this agreement by providing {{termination_notice_days}} days written notice. The Client shall pay for all satisfactory work completed up to the termination date.',
      position: 6,
      source: 'Indian Contract Act, 1872, Sec. 39',
    },
    {
      id: 'c-dispute',
      title: 'Governing law & dispute resolution',
      plainText: 'Specifies the Indian jurisdiction and arbitration procedures for resolving disputes.',
      legalText: 'This agreement shall be governed by the laws of India. Any dispute arising under this agreement shall be settled through mutual negotiation, failing which through arbitration in {{arbitration_city}} under the Arbitration and Conciliation Act, 1996.',
      position: 7,
      source: 'Arbitration and Conciliation Act, 1996',
    },
  ],
};

export const mockTypes = [{ id: 'type-freelance', name: 'Freelance Service Agreement' }];
export const mockExperts = [{ id: 'expert-1', name: 'Advocate Priya Rao', specialization: 'Indian Contract Law & IT Agreements', isAvailable: true }];

// Clean up legacy global key so old shared drafts never leak to new users
if (typeof localStorage !== 'undefined') {
  try {
    localStorage.removeItem('saraldocs_mock_drafts_v1');
  } catch {}
}

export function getCurrentUserId() {
  if (typeof localStorage === 'undefined') return 'anonymous';
  try {
    const raw = localStorage.getItem('mock-user');
    if (raw) {
      const u = JSON.parse(raw);
      if (u?.id) return u.id;
      if (u?.email) return u.email;
    }
  } catch {}
  return 'anonymous';
}

function getUserDraftsKey(userId) {
  const uid = userId || getCurrentUserId();
  return `saraldocs_drafts_user_${uid}`;
}

let _inMemoryDrafts = [];

export function getUserDrafts(userId) {
  if (typeof localStorage === 'undefined') {
    return _inMemoryDrafts;
  }
  try {
    const raw = localStorage.getItem(getUserDraftsKey(userId));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function persistUserDrafts(drafts, userId) {
  if (typeof localStorage === 'undefined') {
    _inMemoryDrafts = Array.isArray(drafts) ? drafts : [];
    return;
  }
  try {
    localStorage.setItem(getUserDraftsKey(userId), JSON.stringify(drafts));
  } catch {}
}

export const mockState = {
  get drafts() {
    if (typeof localStorage === 'undefined') {
      return _inMemoryDrafts;
    }
    return getUserDrafts();
  },
  set drafts(val) {
    if (typeof localStorage === 'undefined') {
      _inMemoryDrafts = Array.isArray(val) ? val : [];
    } else {
      persistUserDrafts(val);
    }
  },
  consultations: [],
  versions: {},
};

export function newMockDraft(templateId = mockTemplate.id, fullTemplate = null) {
  const userId = getCurrentUserId();
  const tpl = fullTemplate || mockTemplate;
  const drafts = getUserDrafts(userId);
  // Count existing drafts of same template type to generate a unique number
  const sameType = drafts.filter((x) => x.templateId === templateId).length;
  const draftNumber = sameType + 1;
  const baseTitle = tpl.title || 'Freelance Service Agreement';
  const typeName = tpl.typeName || tpl.documentType?.name || baseTitle;
  const d = {
    id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `draft-${Date.now()}`,
    userId,
    templateId,
    status: 'in_progress',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    template: {
      ...tpl,
      // Store a unique display title; typeName stays as-is for the Type column
      title: draftNumber > 1 ? `${baseTitle} #${draftNumber}` : baseTitle,
      typeName,
    },
    values: [],
  };
  drafts.unshift(d);
  persistUserDrafts(drafts, userId);
  return d;
}

export function getMockDraft(id) {
  const userId = getCurrentUserId();
  const drafts = getUserDrafts(userId);
  return drafts.find((d) => d.id === id) || null;
}

export function saveMockDraftValues(id, values) {
  const userId = getCurrentUserId();
  const drafts = getUserDrafts(userId);
  const draft = drafts.find((d) => d.id === id);
  if (draft) {
    draft.values = values;
    draft.updatedAt = new Date().toISOString();
    persistUserDrafts(drafts, userId);
  }
  return { values };
}

export function deleteMockDraft(id) {
  const userId = getCurrentUserId();
  const drafts = getUserDrafts(userId);
  const filtered = drafts.filter((d) => String(d.id) !== String(id));
  persistUserDrafts(filtered, userId);
  return { success: true };
}
