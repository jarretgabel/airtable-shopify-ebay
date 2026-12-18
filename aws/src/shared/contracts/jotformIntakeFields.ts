// JotForm question names for the StereoBuyers intake form. Shared by the backend mapper and the
// intake API test form so both use the same names.

// Seller details, sent once per submission and copied onto every item row.
export const JOTFORM_SELLER_FIELDS = {
  name: 'name',
  email: 'email',
  phone: 'typeA19',
  zipCode: 'zipCode',
  location: 'whereAre',
  howDidYouHear: 'typeA162',
  mailingListOptIn: 'joinOur',
  anythingMore: 'anythingMore161',
} as const;

export interface JotFormItemSlot {
  slotIndex: number;
  brand: string;
  model: string;
  cosmeticCondition: string;
  anyIssues: string;
  pictures: string;
  originalOwner: string;
  originalPackaging: string;
  exposureTo: string;
}

// The form has 10 pre-built item slots, each a page with the same questions under different names.
// A seller moves to the next slot by answering "Add more equipment to sell?" = Yes.
// Slots 1-8 use numbered names; slot 9 has the plain names; slot 10 holds the oldest questions.
// Slot 10 quirk: question 'originalOwner' is labelled "Original packaging?" in the form.
export const JOTFORM_ITEM_SLOTS: readonly JotFormItemSlot[] = [
  { slotIndex: 1,  brand: 'brand243', model: 'model244', cosmeticCondition: 'cosmeticCondition247', anyIssues: 'anyIssues250', pictures: 'pictures249',  originalOwner: 'originalOwner245',  originalPackaging: 'originalPackaging246', exposureTo: 'exposureTo'     },
  { slotIndex: 2,  brand: 'brand234', model: 'model235', cosmeticCondition: 'cosmeticCondition238', anyIssues: 'anyIssues241', pictures: 'pictures240',  originalOwner: 'originalOwner236',  originalPackaging: 'originalPackaging237', exposureTo: 'exposureTo239'  },
  { slotIndex: 3,  brand: 'brand225', model: 'model226', cosmeticCondition: 'cosmeticCondition229', anyIssues: 'anyIssues232', pictures: 'pictures231',  originalOwner: 'originalOwner227',  originalPackaging: 'originalPackaging228', exposureTo: 'exposureTo230'  },
  { slotIndex: 4,  brand: 'brand216', model: 'model217', cosmeticCondition: 'cosmeticCondition220', anyIssues: 'anyIssues223', pictures: 'pictures222',  originalOwner: 'originalOwner218',  originalPackaging: 'originalPackaging219', exposureTo: 'exposureTo221'  },
  { slotIndex: 5,  brand: 'brand207', model: 'model208', cosmeticCondition: 'cosmeticCondition211', anyIssues: 'anyIssues214', pictures: 'pictures213',  originalOwner: 'originalOwner209',  originalPackaging: 'originalPackaging210', exposureTo: 'exposureTo212'  },
  { slotIndex: 6,  brand: 'brand198', model: 'model199', cosmeticCondition: 'cosmeticCondition202', anyIssues: 'anyIssues205', pictures: 'pictures204',  originalOwner: 'originalOwner200',  originalPackaging: 'originalPackaging201', exposureTo: 'exposureTo203'  },
  { slotIndex: 7,  brand: 'brand189', model: 'model190', cosmeticCondition: 'cosmeticCondition193', anyIssues: 'anyIssues196', pictures: 'pictures195',  originalOwner: 'originalOwner191',  originalPackaging: 'originalPackaging192', exposureTo: 'exposureTo194'  },
  { slotIndex: 8,  brand: 'brand180', model: 'model181', cosmeticCondition: 'cosmeticCondition184', anyIssues: 'anyIssues187', pictures: 'pictures186',  originalOwner: 'originalOwner182',  originalPackaging: 'originalPackaging183', exposureTo: 'exposureTo185'  },
  { slotIndex: 9,  brand: 'brand',    model: 'model',    cosmeticCondition: 'cosmeticCondition',    anyIssues: 'anyIssues178', pictures: 'pictures',     originalOwner: 'originalOwner173',  originalPackaging: 'originalPackaging',    exposureTo: 'exposureTo176'  },
  { slotIndex: 10, brand: 'typeA13',  model: 'typeA15',  cosmeticCondition: 'typeA26',              anyIssues: 'anyIssues',    pictures: 'fileUpload',   originalOwner: 'typeA23',           originalPackaging: 'originalOwner',        exposureTo: 'typeA28'        },
];

export const JOTFORM_SHARED_FIELD_NAMES: readonly string[] = Object.values(JOTFORM_SELLER_FIELDS);

export const JOTFORM_ITEM_SLOT_FIELD_NAMES: readonly string[] = JOTFORM_ITEM_SLOTS.flatMap((slot) => [
  slot.brand,
  slot.model,
  slot.cosmeticCondition,
  slot.anyIssues,
  slot.pictures,
  slot.originalOwner,
  slot.originalPackaging,
  slot.exposureTo,
]);

// File-upload question names; their values are image URLs.
export const JOTFORM_PICTURE_FIELD_NAMES: readonly string[] = JOTFORM_ITEM_SLOTS.map((slot) => slot.pictures);
