// Collapsible family-tree view for DodecScene instances. Renders nested UL/LI
// with expand/collapse, selection highlight, and per-node action buttons (delete,
// STL export, camera focus). Uses event delegation — no per-node listeners.
// Subscribes to scene.onInstancesChanged() for automatic refresh.

import type { DodecScene, DodecInstance } from '../scene/DodecScene';
import { DODEC_NUM_FACES } from '../data/dodec';
import { buildSnapshotDataFromInstance } from '../lib/instanceExport';
import { showStlDialog } from './StlDialog';

export interface TreeCallbacks {
  onDelete(id: number): void;
  onSelect(id: number | null): void;
  onFocus(id: number): void;
}

interface TreeNode {
  inst: DodecInstance;
  children: TreeNode[];
  expanded: boolean;
}

export interface TreeViewHandle {
  update(): void;
  destroy(): void;
}

export function mountRecursiveTreeView(
  host: HTMLElement,
  scene: DodecScene,
  callbacks: TreeCallbacks,
): TreeViewHandle {
  let selectedId: number | null = null;

  const root = document.createElement('div');
  root.className = 'rc-tree';
  host.appendChild(root);

  const buildTree = (): TreeNode[] => {
    const childrenMap = new Map<number | null, DodecInstance[]>();
    for (const inst of scene.instances) {
      const pid = inst.parentId ?? null;
      let list = childrenMap.get(pid);
      if (!list) {
        list = [];
        childrenMap.set(pid, list);
      }
      list.push(inst);
    }

    const build = (parentId: number | null): TreeNode[] => {
      const kids = childrenMap.get(parentId) ?? [];
      return kids.map(inst => {
        const children = build(inst.id);
        const expanded = selectedId !== null && hasDescendant(inst, selectedId, childrenMap);
        return { inst, children, expanded };
      });
    };
    return build(null);
  };

  const hasDescendant = (
    inst: DodecInstance,
    targetId: number,
    childrenMap: Map<number | null, DodecInstance[]>,
  ): boolean => {
    if (inst.id === targetId) return true;
    const kids = childrenMap.get(inst.id);
    if (!kids) return false;
    for (const k of kids) {
      if (hasDescendant(k, targetId, childrenMap)) return true;
    }
    return false;
  };

  let treeData: TreeNode[] = [];

  const render = () => {
    treeData = buildTree();
    root.innerHTML = '';
    const ul = document.createElement('ul');
    for (const node of treeData) renderNode(ul, node, 0);
    root.appendChild(ul);
  };

  const renderNode = (parentUl: HTMLUListElement, node: TreeNode, depth: number): void => {
    const li = document.createElement('li');
    const row = document.createElement('div');
    row.className = 'rc-tree-node';
    if (selectedId === node.inst.id) {
      row.setAttribute('data-selected', 'true');
    }
    row.style.paddingLeft = `${depth * 18 + 6}px`;
    row.dataset.nodeId = String(node.inst.id);

    // Expand/collapse caret.
    const caret = document.createElement('span');
    caret.className = 'rc-tree-toggle';
    if (node.children.length === 0) {
      caret.classList.add('leaf');
    } else {
      caret.textContent = node.expanded ? '▾' : '▸';
      if (!node.expanded) caret.classList.add('collapsed');
    }
    row.appendChild(caret);

    // Label.
    const label = document.createElement('span');
    label.className = 'rc-tree-label';
    const localId = (node.inst.sourceFaceId ?? 0) % DODEC_NUM_FACES;
    const parentStr = node.inst.parentId !== null ? `← D${node.inst.parentId}-F${localId}` : 'seed';
    label.textContent = `D-${node.inst.id} (lvl ${node.inst.depth})`;
    label.title = `${parentStr}`;
    row.appendChild(label);

    // Action buttons — visible on row hover.
    const actions = document.createElement('span');
    actions.className = 'rc-tree-actions';

    const focusBtn = document.createElement('button');
    focusBtn.className = 'rc-act-focus';
    focusBtn.textContent = '⊙';
    focusBtn.title = 'Fly camera to this dodecahedron';
    actions.appendChild(focusBtn);

    const stlBtn = document.createElement('button');
    stlBtn.className = 'rc-act-stl';
    stlBtn.textContent = 'STL';
    stlBtn.title = 'Export as STL';
    actions.appendChild(stlBtn);

    const delBtn = document.createElement('button');
    delBtn.className = 'rc-act-delete';
    delBtn.textContent = '✕';
    delBtn.title = 'Delete this dodecahedron and all descendants';
    actions.appendChild(delBtn);

    row.appendChild(actions);
    li.appendChild(row);

    // Children.
    if (node.children.length > 0) {
      const childUl = document.createElement('ul');
      if (!node.expanded) childUl.style.display = 'none';
      for (const child of node.children) renderNode(childUl, child, depth + 1);
      li.appendChild(childUl);
    }

    parentUl.appendChild(li);
  };

  // Event delegation on root.
  root.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;

    // Find the row that was clicked.
    const row = target.closest<HTMLElement>('.rc-tree-node');
    if (!row) return;
    const id = Number(row.dataset.nodeId);
    if (isNaN(id)) return;

    // Caret toggle?
    if (target.closest('.rc-tree-toggle')) {
      const node = findNode(treeData, id);
      if (node && node.children.length > 0) {
        node.expanded = !node.expanded;
        render();
      }
      return;
    }

    // Action buttons.
    if (target.closest('.rc-act-delete')) {
      callbacks.onDelete(id);
      if (selectedId === id) {
        selectedId = null;
        callbacks.onSelect(null);
      }
      return;
    }
    if (target.closest('.rc-act-stl')) {
      const inst = scene.instances.find(i => i.id === id);
      if (inst) {
        const data = buildSnapshotDataFromInstance(inst);
        showStlDialog(data, `dodecahedron_D${inst.id}.stl`, `D-${inst.id}`);
      }
      return;
    }
    if (target.closest('.rc-act-focus')) {
      callbacks.onFocus(id);
      return;
    }

    // Row click → select.
    selectedId = id;
    callbacks.onSelect(id);
    render();
  });

  const findNode = (nodes: TreeNode[], id: number): TreeNode | null => {
    for (const n of nodes) {
      if (n.inst.id === id) return n;
      const found = findNode(n.children, id);
      if (found) return found;
    }
    return null;
  };

  // Subscribe to scene changes.
  const unsub = scene.onInstancesChanged(() => {
    // If selected instance was removed, clear selection.
    if (selectedId !== null && !scene.instances.some(i => i.id === selectedId)) {
      selectedId = null;
      callbacks.onSelect(null);
    }
    render();
  });

  render();

  return {
    update: render,
    destroy: () => {
      unsub();
      root.remove();
    },
  };
}
