// Reads a Cartão de Cidadão through the official Autenticação.gov SDK and prints JSON.
//
// The card sits in a virtual reader (vsmartcard vpcd) whose commands are relayed to the real card
// by the reader app (iPad or Mac). The SDK talks to AMA for the address as usual.
//
// The address PIN is verified with a PLACEHOLDER. The reader app swaps in the real PIN, typed on the
// device holding the card, so the real PIN never reaches this process.
//
// Usage: ccread [--reader "Virtual PCD"] [--timeout 90]
// stdout: one JSON object. stderr: progress lines ("status: ...").

#include <eidlib.h>
#include <eidlibException.h>

#include <chrono>
#include <cstdio>
#include <cstring>
#include <string>
#include <thread>

using namespace eIDMW;

static const char *PIN_PLACEHOLDER = "0000";

static std::string json(const char *s) {
	std::string out = "\"";
	for (const unsigned char *p = (const unsigned char *)(s ? s : ""); *p; ++p) {
		switch (*p) {
		case '"': out += "\\\""; break;
		case '\\': out += "\\\\"; break;
		case '\n': out += "\\n"; break;
		case '\r': out += "\\r"; break;
		case '\t': out += "\\t"; break;
		default:
			if (*p < 0x20) {
				char buf[8];
				snprintf(buf, sizeof buf, "\\u%04x", *p);
				out += buf;
			} else {
				out += (char)*p;
			}
		}
	}
	return out + "\"";
}

static void status(const char *msg) {
	fprintf(stderr, "status: %s\n", msg);
	fflush(stderr);
}

// Tells the reader the read is over, so it can disconnect (vpcd itself never closes the link).
// CLA FF is invalid for a real card; the reader answers it without forwarding.
static void endRelay(PTEID_EIDCard *card) {
	if (!card) return;
	try {
		const unsigned char bye[] = {0xFF, 0xEE, 0x00, 0x00};
		card->sendAPDU(PTEID_ByteArray(bye, sizeof bye));
	} catch (...) {
	}
}

static int fail(const std::string &code, const std::string &message) {
	printf("{\"ok\":false,\"error\":%s,\"message\":%s}\n", json(code.c_str()).c_str(), json(message.c_str()).c_str());
	return 1;
}

int main(int argc, char **argv) {
	std::string readerMatch = "Virtual PCD";
	int timeoutSeconds = 90;
	for (int i = 1; i < argc - 1; i++) {
		if (!strcmp(argv[i], "--reader")) readerMatch = argv[++i];
		else if (!strcmp(argv[i], "--timeout")) timeoutSeconds = atoi(argv[++i]);
	}

	int rc = 0;
	PTEID_EIDCard *cardPtr = nullptr;
	PTEID_InitSDK();
	try {
		PTEID_ReaderSet &readers = PTEID_ReaderSet::instance();

		// Wait for the reader to connect: until then the virtual reader has no card.
		status("waiting_for_card");
		PTEID_ReaderContext *reader = nullptr;
		auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(timeoutSeconds);
		while (!reader) {
			unsigned long count = readers.readerCount(true);
			for (unsigned long i = 0; i < count; i++) {
				std::string name = readers.getReaderName(i);
				if (name.find(readerMatch) == std::string::npos) continue;
				PTEID_ReaderContext &candidate = readers.getReaderByNum(i);
				if (candidate.isCardPresent()) {
					reader = &candidate;
					break;
				}
			}
			if (reader) break;
			if (std::chrono::steady_clock::now() > deadline) {
				PTEID_ReleaseSDK();
				return fail("timeout", "No card appeared in a reader matching \"" + readerMatch + "\".");
			}
			std::this_thread::sleep_for(std::chrono::milliseconds(500));
		}

		PTEID_EIDCard &card = reader->getEIDCard();
		cardPtr = &card;

		status("reading_id");
		PTEID_EId &id = card.getID();
		std::string idJson = "{";
		idJson += "\"given_name\":" + json(id.getGivenName());
		idJson += ",\"surname\":" + json(id.getSurname());
		idJson += ",\"document_number\":" + json(id.getDocumentNumber());
		idJson += ",\"civil_id_number\":" + json(id.getCivilianIdNumber());
		idJson += ",\"tax_number\":" + json(id.getTaxNo());
		idJson += ",\"social_security_number\":" + json(id.getSocialSecurityNumber());
		idJson += ",\"health_number\":" + json(id.getHealthNumber());
		idJson += ",\"date_of_birth\":" + json(id.getDateOfBirth());
		idJson += ",\"gender\":" + json(id.getGender());
		idJson += ",\"nationality\":" + json(id.getNationality());
		idJson += ",\"valid_until\":" + json(id.getValidityEndDate());
		idJson += "}";

		status("verifying_address_pin");
		PTEID_Pin &pin = card.getPins().getPinByPinRef(PTEID_Pin::ADDR_PIN);
		unsigned long remaining = 0;
		if (!pin.verifyPin(PIN_PLACEHOLDER, remaining, false)) {
			endRelay(cardPtr);
			PTEID_ReleaseSDK();
			return fail("wrong_pin", "Address PIN rejected. Tries left: " + std::to_string(remaining));
		}

		status("reading_address");
		PTEID_Address &a = card.getAddr();
		std::string addrJson = "{";
		addrJson += "\"national\":";
		addrJson += a.isNationalAddress() ? "true" : "false";
		if (a.isNationalAddress()) {
			addrJson += ",\"district\":" + json(a.getDistrict());
			addrJson += ",\"municipality\":" + json(a.getMunicipality());
			addrJson += ",\"civil_parish\":" + json(a.getCivilParish());
			addrJson += ",\"street_type\":" + json(a.getStreetType());
			addrJson += ",\"street_name\":" + json(a.getStreetName());
			addrJson += ",\"building_type\":" + json(a.getBuildingType());
			addrJson += ",\"door_number\":" + json(a.getDoorNo());
			addrJson += ",\"floor\":" + json(a.getFloor());
			addrJson += ",\"side\":" + json(a.getSide());
			addrJson += ",\"place\":" + json(a.getPlace());
			addrJson += ",\"locality\":" + json(a.getLocality());
			addrJson += ",\"zip4\":" + json(a.getZip4());
			addrJson += ",\"zip3\":" + json(a.getZip3());
			addrJson += ",\"postal_locality\":" + json(a.getPostalLocality());
		} else {
			addrJson += ",\"country\":" + json(a.getForeignCountry());
			addrJson += ",\"address\":" + json(a.getForeignAddress());
			addrJson += ",\"city\":" + json(a.getForeignCity());
			addrJson += ",\"region\":" + json(a.getForeignRegion());
			addrJson += ",\"locality\":" + json(a.getForeignLocality());
			addrJson += ",\"postal_code\":" + json(a.getForeignPostalCode());
		}
		addrJson += "}";

		endRelay(cardPtr);
		printf("{\"ok\":true,\"id\":%s,\"address\":%s}\n", idJson.c_str(), addrJson.c_str());
		status("done");
	} catch (PTEID_Exception &e) {
		endRelay(cardPtr);
		char code[32];
		snprintf(code, sizeof code, "0x%08lx", (unsigned long)e.GetError());
		rc = fail("sdk_error", std::string("SDK error ") + code + ": " + e.GetMessage());
	}
	PTEID_ReleaseSDK();
	return rc;
}
