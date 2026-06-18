import type { Property, PropertyType } from '@ai-realtor/shared';

export interface AvitoFormPayload {
  categoryPath: string[];
  title: string;
  description: string;
  priceRub: number;
  addressText: string;
  attributes: Record<string, string | number | boolean>;
  photoUrls: string[];
}

const CATEGORY_PATH: Record<PropertyType, string[]> = {
  apartment: ['Недвижимость', 'Квартиры', 'Продам'],
  room: ['Недвижимость', 'Комнаты', 'Продам'],
  house: ['Недвижимость', 'Дома, дачи, коттеджи', 'Продам'],
  townhouse: ['Недвижимость', 'Дома, дачи, коттеджи', 'Продам'],
  land: ['Недвижимость', 'Земельные участки', 'Продам'],
  commercial: ['Недвижимость', 'Коммерческая недвижимость', 'Продам'],
  garage: ['Недвижимость', 'Гаражи и машиноместа', 'Продам'],
};

export function buildAvitoFormPayload(property: Property): AvitoFormPayload {
  const priceRub = Math.round(Number(property.priceKopecks) / 100);

  const attrs: Record<string, string | number | boolean> = {};
  if (property.attributes.totalArea) attrs.area = property.attributes.totalArea;
  if (property.attributes.livingArea) attrs.livingArea = property.attributes.livingArea;
  if (property.attributes.kitchenArea) attrs.kitchenArea = property.attributes.kitchenArea;
  if (property.attributes.rooms != null) attrs.rooms = property.attributes.rooms;
  if (property.attributes.floor != null) attrs.floor = property.attributes.floor;
  if (property.attributes.totalFloors != null) attrs.totalFloors = property.attributes.totalFloors;
  if (property.attributes.buildYear) attrs.year = property.attributes.buildYear;
  if (property.attributes.balcony != null) attrs.balcony = property.attributes.balcony;

  return {
    categoryPath: CATEGORY_PATH[property.type],
    title: property.title,
    description: property.description,
    priceRub,
    addressText: property.address.fullText,
    attributes: attrs,
    photoUrls: property.photos.map((p) => p.url),
  };
}
