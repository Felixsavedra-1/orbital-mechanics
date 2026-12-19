'use strict';

const _anchor = new THREE.Vector3(), _head = new THREE.Vector3(), _headQ = new THREE.Quaternion();

// Each tab is a self-contained scene graph under one root group.
class View {
  constructor(pose) {
    this.root = new THREE.Group();
    this.root.visible = false;
    scene.add(this.root);
    this.labels = new LabelSet();
    this.labels.setVisible(false);
    this.built = false;
    this.hud = '';
    this.pose = pose;
    this.sun = new THREE.Vector4(0, 0, 0, 1);
    this.ambCam = null;
  }
  ensureBuilt() { if (!this.built) { this.build(); this.built = true; } }
  activate() {
    this.ensureBuilt();
    this.root.visible = true;
    this.labels.setVisible(true);
    SUN.value.copy(this.sun);
    this.ambCam = null;
  }
  restartAmbient() {}
  deactivate() {
    this.root.visible = false;
    this.labels.setVisible(false);
    if (this.director) this.director.reset();
  }
  subjectPos() { return this.craft.getWorldPosition(_anchor); }
  subjectHeading() { return _head.set(0, 1, 0).applyQuaternion(this.craft.getWorldQuaternion(_headQ)); }
  occluders() { return null; }
  camOccluders() { return null; }
  hudTick() {}
}
