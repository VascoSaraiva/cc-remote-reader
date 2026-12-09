// Maps the result of a card reading to the demo form's fields: re-cases the upper-case names,
// formats the document number and dates, and joins the address parts.

const LOWERCASE_NAME_PARTICLES = ['de', 'da', 'das', 'do', 'dos', 'e', 'del', 'van', 'von']

const clean = value => (value || '').replace(/\s+/g, ' ').trim()
const digitsOnly = value => (value || '').replace(/\D/g, '')
const join = (...parts) => parts.map(clean).filter(Boolean).join(' ')

// The card stores names in upper case; only re-case when the name is all upper case.
export function formatPersonName (name) {
  const value = clean(name)
  if (!value || value !== value.toUpperCase()) {
    return value
  }
  return value
    .toLowerCase()
    .split(' ')
    .map((word, index) =>
      index > 0 && LOWERCASE_NAME_PARTICLES.includes(word)
        ? word
        : word.replace(/(^|[-'])(\p{L})/gu, (m, sep, letter) => sep + letter.toUpperCase())
    )
    .join(' ')
}

// "123456789ZZ4" / "12345678 9 ZZ4" -> "12345678 9 ZZ4"
export function formatDocumentNumber (value) {
  const compact = (value || '').replace(/\s+/g, '').toUpperCase()
  const match = compact.match(/^(\d{8})(\d)([A-Z0-9]{3})$/)
  return match ? `${match[1]} ${match[2]} ${match[3]}` : clean(value)
}

// "31 12 1990", "31/12/1990", "31-12-1990", "1990-12-31", "19901231" -> "1990-12-31"
export function toIsoDate (value) {
  const v = clean(value)
  let m = v.match(/^(\d{2})\D(\d{2})\D(\d{4})$/)
  if (m) {
    return `${m[3]}-${m[2]}-${m[1]}`
  }
  m = v.match(/^(\d{4})\D?(\d{2})\D?(\d{2})$/)
  if (m) {
    return `${m[1]}-${m[2]}-${m[3]}`
  }
  return undefined
}

/**
 * @param {object} result  `result` of GET /api/reads/:id: {id: {...}, address: {...}}
 * @returns {object} only the form fields the card provided a value for
 */
export function mapCitizenCardReadToUserFields (result) {
  const id = result.id || {}
  const address = result.address || {}
  const genders = { M: 'Masculino', F: 'Feminino' }
  const nationality = clean(id.nationality).toUpperCase()

  const fields = {
    name: formatPersonName(join(id.given_name, id.surname)),
    birthdate: toIsoDate(id.date_of_birth),
    nif: digitsOnly(id.tax_number),
    niss: digitsOnly(id.social_security_number),
    gender: genders[clean(id.gender).toUpperCase()],
    nationality: nationality === 'PRT' ? 'Portuguesa' : nationality,
    idDocumentType: 'CC',
    idDocumentNumber: formatDocumentNumber(id.document_number),
    idDocumentDate: toIsoDate(id.valid_until)
  }

  if (address.national) {
    Object.assign(fields, {
      street: join(address.street_type, address.street_name),
      door: clean(address.door_number),
      floor: join(address.floor, address.side),
      locality: clean(address.postal_locality) || clean(address.locality),
      zipCode: address.zip4 && address.zip3 ? `${clean(address.zip4)}-${clean(address.zip3)}` : undefined
    })
  } else if (address.national === false) {
    // Foreign address: the Portuguese postal code field doesn't apply.
    Object.assign(fields, {
      street: clean(address.address),
      locality: clean(address.city) || clean(address.locality)
    })
  }

  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined && value !== null && value !== '')
  )
}
