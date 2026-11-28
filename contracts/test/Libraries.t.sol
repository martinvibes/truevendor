// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

import {Handles} from "../src/libraries/Handles.sol";
import {HexStrings} from "../src/libraries/HexStrings.sol";
import {Paging} from "../src/libraries/Paging.sol";
import {QieNames} from "../src/libraries/QieNames.sol";

contract HexStringsTest is Test {
    function testFuzz_roundTripsLowercase(address account) public pure {
        (bool ok, address parsed) = HexStrings.parseAddress(Strings.toHexString(account));
        assertTrue(ok);
        assertEq(parsed, account);
    }

    function testFuzz_roundTripsChecksummed(address account) public pure {
        (bool ok, address parsed) = HexStrings.parseAddress(Strings.toChecksumHexString(account));
        assertTrue(ok);
        assertEq(parsed, account);
    }

    function test_rejectsMalformedInput() public pure {
        string[6] memory bad = [
            "",
            "0x",
            "e63a7e2c9b068056916d02807a976d42d460c92f",
            "0xe63a7e2c9b068056916d02807a976d42d460c92", // 39 digits
            "0xe63a7e2c9b068056916d02807a976d42d460c92g", // non-hex
            "1xe63a7e2c9b068056916d02807a976d42d460c92f"
        ];
        for (uint256 i; i < bad.length; ++i) {
            (bool ok,) = HexStrings.parseAddress(bad[i]);
            assertFalse(ok, bad[i]);
        }
    }

    function test_isZeroAddress() public pure {
        assertTrue(HexStrings.isZeroAddress("0x0000000000000000000000000000000000000000"));
        assertFalse(HexStrings.isZeroAddress("0xe63a7e2c9b068056916d02807a976d42d460c92f"));
        assertFalse(HexStrings.isZeroAddress("TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g"));
    }
}

contract QieNamesTest is Test {
    function test_acceptsCanonicalNames() public pure {
        assertTrue(QieNames.isValid("anish.qie"));
        assertTrue(QieNames.isValid("ada-fashion-2.qie"));
        assertTrue(QieNames.isValid("a.qie"));
    }

    function test_rejectsNonCanonicalNames() public pure {
        string[8] memory bad = [
            ".qie",
            "Anish.qie",
            "anish.QIE",
            "anish",
            "anish.eth",
            "an ish.qie",
            "an.ish.qie",
            "anish.qie "
        ];
        for (uint256 i; i < bad.length; ++i) {
            assertFalse(QieNames.isValid(bad[i]), bad[i]);
        }
    }

    function test_enforcesMaxLength() public pure {
        string memory label64 = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
        assertTrue(QieNames.isValid(string.concat(label64, ".qie")));
        assertFalse(QieNames.isValid(string.concat(label64, "a.qie")));
    }
}

contract HandlesTest is Test {
    function test_acceptsNormalisedHandles() public pure {
        assertTrue(Handles.isNormalized("ada.fashion"));
        assertTrue(Handles.isNormalized("gadget_hub_ng"));
        assertTrue(Handles.isNormalized("x"));
    }

    function test_rejectsUnnormalisedHandles() public pure {
        string[6] memory bad = ["", "@ada", "Ada.Fashion", "ada fashion", "ada-fashion", "ada!"];
        for (uint256 i; i < bad.length; ++i) {
            assertFalse(Handles.isNormalized(bad[i]), bad[i]);
        }
        assertFalse(Handles.isNormalized("abcdefghijklmnopqrstuvwxyz0123456")); // 33 chars
    }

    function test_subjectIsKeccakOfHandle() public pure {
        assertEq(Handles.subjectOf("ada.fashion"), keccak256("ada.fashion"));
    }
}

contract PagingTest is Test {
    function testFuzz_boundsAreWithinRange(uint256 total, uint256 offset, uint256 limit)
        public
        pure
    {
        total = bound(total, 0, 10_000);
        (uint256 start, uint256 end) = Paging.bounds(total, offset, limit);
        assertLe(start, end);
        assertLe(end, total);
        assertLe(end - start, Paging.MAX_PAGE);
        if (offset < total) assertEq(start, offset);
    }
}
