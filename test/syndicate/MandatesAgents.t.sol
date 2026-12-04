// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Mandates} from "../../src/Mandates.sol";

/// The one change to a Rialto contract: one owner may bind several agent keys, each with a limit.
contract MandatesAgentsTest is Test {
    Mandates m = new Mandates();
    address owner = makeAddr("owner");
    address other = makeAddr("other");
    address k1 = makeAddr("k1");
    address k2 = makeAddr("k2");

    function test_bindsSeveralKeys() public {
        vm.startPrank(owner);
        m.setMandate(address(0), 100, 1_000, 0, 1 days);
        m.setAgentLimit(k1, 300);
        m.setAgentLimit(k2, 400);
        vm.stopPrank();
        assertEq(m.ownerOfAgent(k1), owner);
        assertEq(m.ownerOfAgent(k2), owner);
        assertEq(m.agentLimitOf(k1).maxTotal, 300);
        assertTrue(m.agentLimitOf(k2).active);
    }

    function test_keyBoundElsewhereCannotBeAdopted() public {
        vm.prank(owner);
        m.setAgentLimit(k1, 300);
        vm.prank(other);
        vm.expectRevert(Mandates.AgentAlreadyBound.selector);
        m.setAgentLimit(k1, 300);
        vm.prank(other);
        vm.expectRevert(Mandates.AgentAlreadyBound.selector);
        m.setMandate(k1, 1, 1, 0, 1);
    }

    function test_removeAgentFreesTheKey() public {
        vm.prank(owner);
        m.setAgentLimit(k1, 300);
        vm.prank(other);
        vm.expectRevert(Mandates.NotYourAgent.selector);
        m.removeAgent(k1);
        vm.prank(owner);
        m.removeAgent(k1);
        assertEq(m.ownerOfAgent(k1), address(0));
        assertFalse(m.agentLimitOf(k1).active);
        vm.prank(other);
        m.setAgentLimit(k1, 50);
        assertEq(m.agentLimitOf(k1).maxTotal, 50);
    }

    /// A limit set by a previous owner never carries over to a new one.
    function test_staleLimitDoesNotFollowTheKey() public {
        vm.startPrank(owner);
        m.setMandate(k1, 1, 1, 0, 1); // k1 is the primary agent
        m.setAgentLimit(k1, 999); // and also has a limit
        m.setMandate(k2, 1, 1, 0, 1); // replacing the primary releases k1
        vm.stopPrank();
        assertEq(m.ownerOfAgent(k1), address(0));
        vm.prank(other);
        m.setMandate(k1, 1, 1, 0, 1); // another owner adopts k1 as primary
        assertFalse(m.agentLimitOf(k1).active, "old limit ignored");
    }

    function test_rejectsZeroAndSelf() public {
        vm.startPrank(owner);
        vm.expectRevert(Mandates.ZeroAgent.selector);
        m.setAgentLimit(address(0), 1);
        vm.expectRevert(Mandates.AgentIsOwner.selector);
        m.setAgentLimit(owner, 1);
        vm.stopPrank();
    }
}
