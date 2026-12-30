"""Offline publication and selection tests with synthetic data."""
import base64
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import backend as b
import deploy as d
import server

class Publication(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.game=self.root/"Game folder"
        self.game.mkdir()
        for name in b.FILES:
            p=self.game/name
            p.parent.mkdir(parents=True,exist_ok=True)
            p.touch()
        self.bridge=self.root/"VinylBridge"
        self.bridge.touch()
        self.data=self.root/"data"
        self.data.mkdir()
        self.sets=self.data/"sets"
        self.selection=self.data/"selection.json"
        b.save(self.selection,{"game":str(self.game),"generation":None})
        self.patches=[
            patch.multiple(d,DATA=self.data,SETS=self.sets,SELECTION=self.selection,
                           ACTIVE=self.data/"active.txt",VIEW=self.data/"view",BRIDGE=self.bridge),
            patch.object(d,"installed",return_value=True),
            patch.object(d,"select_mount_helper"),
            patch.object(b,"check_closed"),
            patch.object(b,"SUPPORTED",{"car1":"Car 1","car2":"Car 2"}),
            patch.multiple(server,game=self.game,bridge=self.bridge,cars=[{"code":"car1"},{"code":"car2"}])
        ]
        for p in self.patches:
            p.start()
            self.addCleanup(p.stop)

    def fake_export(self,bridge,command,game,gen):
        assert game==self.game
        if command=="publish":
            (gen/"ready").write_text("fixture")

    def fake_activate(self,game,gen,bridge):
        b.save(self.selection,{"game":str(game),"generation":str(gen)})

    def payload(self,name,code="car1",identity="",last=b"one"):
        data=b"\x89PNG\r\n\x1a\n"+bytes(8)+bytes.fromhex("0000080000000800")+last
        return dict(code=code,name=name,id=identity,png=base64.b64encode(data).decode())

    def test_part_capabilities(self):
        part=dict(id="splitter_01",group="splitter",finish="Livery",color="#112233")
        stock=dict(part,finish="Stock")
        item=dict(id=part["id"],group=part["group"],canExport=True,canProject=True,paintMethod="atlas")
        with patch.object(server,"part_catalog",return_value=[item]):
            self.assertEqual(server.coatings("car1",[part]),[part])
            self.assertEqual(server.coatings("car1",[stock]),[])
            for bad in ([part,part],[dict(part,group="a")],[dict(part,nativeVerified=True)]):
                with self.assertRaises(b.Error):
                    server.coatings("car1",bad)
            item.update(canProject=False,paintMethod="material")
            with self.assertRaises(b.Error):
                server.coatings("car1",[part])
            self.assertEqual(len(server.coatings("car1",[dict(part,finish="Solid")])),1)

    def test_preview_mode(self):
        with patch.object(server,'preview_only',True):
            self.assertFalse(server.status()['native'])
            with self.assertRaises(b.Error):
                server.publish(self.payload("No writes"))

    def test_empty_add_second_and_replace(self):
        self.assertTrue(server.status()["ready"])
        self.assertEqual(server.status()["works"],[])
        with patch.object(b,"normalize",side_effect=lambda s,t:t.write_bytes(Path(s).read_bytes())), \
             patch.object(b,"run",side_effect=self.fake_export), \
             patch.object(d,"activate",side_effect=self.fake_activate):
            first=server.publish(self.payload("First"))
            second=server.publish(self.payload("Second","car2"))
            self.assertNotEqual(first["id"],second["id"])
            gen=server.selected()
            prior=(gen/"images"/(first["id"]+".png")).read_bytes()
            updated=server.publish(self.payload("Updated","car2",second["id"],b"two"))
            self.assertEqual(updated["id"],second["id"])
            gen2=server.selected()
            self.assertEqual(prior,(gen2/"images"/(first["id"]+".png")).read_bytes())
            self.assertTrue((gen/"images"/(second["id"]+".png")).read_bytes().endswith(b"one"))
            self.assertTrue((gen2/"images"/(second["id"]+".png")).read_bytes().endswith(b"two"))
            self.assertEqual([x["name"] for x in server.status()["works"]],["First","Updated"])

    def test_selected_configuration_with_spaces(self):
        conf=self.root/"config.toml"
        conf.write_text('game = "'+str(self.game)+'"\n[title]\nconsole="series-x"\n')
        with patch.object(b,"PENGVIN",conf):
            self.assertEqual(d.configured_game(chooser=False),self.game)
        self.assertEqual(conf.read_text().splitlines()[0],'game = "'+str(self.game)+'"')

    def test_failed_build_does_not_change_selection(self):
        with patch.object(b,"normalize",side_effect=lambda s,t:t.write_bytes(Path(s).read_bytes())), \
             patch.object(b,"run",side_effect=RuntimeError("fixture failure")):
            with self.assertRaises(RuntimeError):
                server.publish(self.payload("Failed"))
        self.assertIsNone(server.selected())
        self.assertEqual(list(self.sets.iterdir()),[])

class FuseHelper(unittest.TestCase):
    def test_selects_compatible_helper(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            old = root/"mount-overlay"
            new = root/"mount-overlay-fuse4"
            def helper(p, script):
                p.write_text("#!/bin/sh\n" + script + "\n")
                p.chmod(0o755)
            helper(old, 'echo "FUSE runtime 310"')
            helper(new, 'echo "FUSE runtime 317"')
            self.assertEqual(d.select_mount_helper(root), new)
            helper(new, 'echo "libfuse3.so.4: not found" >&2; exit 127')
            self.assertEqual(d.select_mount_helper(root), old)
            helper(old, 'echo "libfuse3.so.3: not found" >&2; exit 127')
            with self.assertRaisesRegex(b.Error, "No compatible FUSE mount helper"):
                d.select_mount_helper(root)

    def test_service_stops_without_waiting(self):
        import subprocess
        with patch.object(d.os.path, "ismount", return_value=False), \
             patch.object(d.subprocess, "run", return_value=subprocess.CompletedProcess([], 0, "failed\n", "")), \
             patch.object(d.time, "sleep") as sleep:
            with self.assertRaisesRegex(b.Error, "service stopped unexpectedly"):
                d.wait()
            sleep.assert_not_called()


if __name__=="__main__":
    unittest.main()
