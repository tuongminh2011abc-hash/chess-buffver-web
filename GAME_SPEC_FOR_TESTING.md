# Đặc tả Toàn diện `chess-buff-web` (Dành cho QA / AI Test)

Bản đặc tả **siêu chi tiết** toàn bộ tính năng, giao diện, cơ chế hoạt động và thuật toán của **`chess-buff-web`**, được thiết kế để đưa vào phần mềm/AI test dò lỗi từng Buff, Event và tương tác biên.

---

## 1. Giới thiệu & Tổng quan dự án
- **Tên dự án**: `chess-buff-web` — Trò chơi cờ vua biến thể (Chess + Buffs + Events + Pháo Đài + Hệ thống Anh Hùng).
- **Tech stack**:
  - Frontend: **React 19.3 + TypeScript 5.8 + Vite 8.4**
  - Engine cờ vua thuần (custom):
    - `src/engine/chessEngine.ts`
    - `src/engine/activeSkills.ts`
    - `src/engine/buffs.ts`
    - `src/engine/events.ts`
    - `src/engine/heroEngine.ts`
    - `src/engine/types.ts`
  - AI / Phân tích ván đấu: **Stockfish.js 10.0.2** (Web Worker) + hệ thống khai cuộc **ECO** (`public/openings/eco.json`)
  - Chơi Online: **Firebase Realtime Database** (`@firebase/app`, `@firebase/database`)

---

## 2. Giao diện (UI) & Các thành phần (`src/components/`)

| Component | Chức năng |
| :--- | :--- |
| `ChessBoard.tsx` | Hiển thị bàn cờ động (`8×8`, `9×9`, hoặc mở rộng thêm 4 hàng giữa thành `12×8`/`13×9` khi có `hero_gift_box`), kéo/thả & click đi quân, highlight nước đi hợp lệ, premove nhiều bước, ô Thiên Phạt, vùng lửa 2×2, hộp quà, thanh máu/năng lượng Anh Hùng. |
| `ChessPieces.tsx` | Render quân cờ thường, quân Dung Hợp (nhiều loại), trạng thái đóng băng (`frozenForTurns`), cháy (`burnPliesLeft`), cầm hộp quà Anh Hùng (`heroGiftsHeld`). |
| `RightPanel.tsx` | Hiển thị danh sách Buff của hai bên, nút kích hoạt Buff chủ động, kỹ năng Anh Hùng, tiến trình ăn quân mở khóa Buff, lịch sử nước đi. |
| `PlayerBar.tsx` | Thanh thông tin người chơi / Bot, quân đã ăn, đồng hồ, trạng thái mất Vua (`kingLostMoves`). |
| `CannonSidePanel.tsx` | Bàn cờ nhỏ 2×2 bên trái chứa 2 khẩu Pháo (hiện khi kích hoạt Event `cannon_siege`), số đạn còn lại (`ammoLeft`), hồi chiêu 5 nước. |
| `SandboxPanel.tsx` | Chế độ thử nghiệm / test: cấp nhanh Buff, kích hoạt Event, đặt quân. |
| `EventRouletteModal.tsx` | Vòng quay Event kiểu CS2 mỗi khi hoàn thành 15 nước đi (`EVENT_TRIGGER_INTERVAL = 15`). |
| `Modals.tsx` | Modal chọn/đổi/thay thế Buff (`pendingBuffDraft`), phong cấp (`pendingPromotion`), kết thúc ván đấu. |
| `AnalysisView.tsx` & `EvalBar.tsx` | Phân tích ván đấu sau trận bằng Stockfish, thanh đánh giá, độ chính xác %, phân loại nước đi. |
| `MatchHistoryModal.tsx` | Lưu & xem lại lịch sử ván đấu. |
| `AppSettingsModal.tsx` | Cài đặt âm thanh, chế độ chơi, giới hạn tier/yêu cầu ăn quân. |
| `UltimateVFXOverlay.tsx` | Hiệu ứng VFX cho các kỹ năng Tối thượng, Dung Hợp, Pháo, Anh Hùng. |
| `Sidebar.tsx` | Thanh điều hướng chính (Chơi, Online, Lịch sử, Phân tích, Cài đặt). |

---

## 3. Cơ chế luật biến thể cốt lõi (`src/engine/chessEngine.ts`)

### 3.1. Chế độ chơi & Điều kiện nhận Buff
- **Standard (`STANDARD_GAME_SETTINGS`)**:
  - `maxRerolls`: 3
  - `common` (max 3): ăn 2 Tốt
  - `uncommon` (max 2): ăn 2 Tốt + 1 (Mã hoặc Tượng)
  - `rare` (max 2): ăn 1 (Mã hoặc Tượng) + 1 Xe
  - `ultimate` (max 1): ăn 1 Hậu + 2 Tốt + 1 (Mã hoặc Tượng)
- **Custom (`DEFAULT_GAME_SETTINGS`)**:
  - `common` (max 5): ăn 1 Tốt
  - `uncommon` (max 3): ăn 1 Mã
  - `rare` (max 2): ăn 1 Xe
  - `ultimate` (max 1): ăn 1 Hậu
- **Phạt khi mất Vua**: `getEffectiveTierConditionGroups(cfg, kingCaptured)` cộng thêm **+1 Tốt** vào mọi điều kiện nhận Buff của bên đã mất Vua.
- **Draft & Reroll**:
  - Chọn 3 buff ngẫu nhiên chưa sở hữu (riêng `ultimate`: 2 lựa chọn nếu chưa có, 1 lựa chọn nếu đã có).
  - Nếu bậc đã đầy (`currentInTier >= tierMax`): chuyển sang bước chọn buff cũ để thay thế hoặc bỏ qua.
  - Từ chối draft (`rejectBuffDraft`): được **+1 lượt reroll**.

### 3.2. Chiếu hết, Mất Vua & Stalemate
- **Chiếu hết (Checkmate)**: Nếu đang bị chiếu và không có nước an toàn cho Vua (`isCheckmateIgnoreKing = true`):
  - Vua **không được đi**, nhưng **được phép bỏ mặc Vua và đi quân khác** (trừ khi chỉ còn mỗi Vua -> thua ngay).
- **Bắt Vua (`capturedPiece.type === 'k'`)**:
  - Bên mất Vua **mất toàn bộ Buff**, tắt `pawnSprintActive`, xóa `canRetreat` của mọi Tốt, xóa các ô Thiên Phạt (`sanctifiedSquares`) của bên đó.
  - Bên mất Vua có **15 nước** để chiếu hết đối phương nhằm giành kết quả **Hòa**. Đến lượt thứ 16 (`kingLostMoves >= 15`) -> **tự động thua**.
- **Stalemate (Hết nước đi)**:
  - Chỉ xử hòa nếu `!inCheck`, `getLegalMovesForGame === 0`, **VÀ** `!canEscapeStalemateWithSkill(state)` (không còn kỹ năng chủ động nào có thể thay thế nước đi hoặc mở khóa nước đi hợp lệ).
- **Hòa khác**:
  - Lặp lại thế cờ 3 lần (`positionCounts[hash] >= 3`).
  - Luật 50 nước (`halfMoveClock >= 100`).
- **Ăn sạch quân**: Bên nào còn 0 quân trên bàn -> thua ngay.

### 3.3. Premove (`src/engine/premove.ts`)
- Cho phép xếp hàng nhiều premove trên `virtualBoard`.
- Cho phép nhắm vào ô trống, quân địch (trừ Vua), hoặc quân đồng minh (để premove ăn lại).
- **Lưu ý để test**: `inBounds(r, c, size = 8)` trong `premove.ts` đang hardcode `size = 8` (tiềm ẩn lỗi khi bàn cờ mở rộng lên `9×9` hoặc thêm 4 hàng giữa).

---

## 4. Danh sách SIÊU CHI TIẾT toàn bộ Buff (`src/engine/buffs.ts`, `src/engine/activeSkills.ts`)

### 4.1. Sơ cấp (`common`) — 14 Buff
1. **`pawn_sprint` (Tốt Thần Tốc)** | `active` | Free (`costsTurn: false`) | `stalemateRole: 'unlocks_move'`
   - Kích hoạt `pawnSprintActive[color] = true`. Cho phép 1 Tốt ngoài hàng xuất phát tiến 2 ô đúng 1 lần.
   - Bị chặn bởi `knight_aura` (Mã Uy Hiếp).
   - Tự mất buff khi thực hiện nước đi 2 ô từ hàng khác hàng xuất phát.
2. **`pawn_retreat` (Tốt Lùi Bước)** | `active` | Free | `stalemateRole: 'unlocks_move'`
   - Gán `canRetreat: true` cho tối đa 2 Tốt vĩnh viễn (lùi thẳng 1 ô vào ô trống).
   - Mất `canRetreat` khi Vua bị bắt.
3. **`pawn_sidestep` (Bước Nhảy Tốt)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Dịch 1 Tốt sang ô trống ngay bên trái hoặc phải.
4. **`pawn_forward_capture` (Tốt Xung Phong)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Tốt ăn thẳng 1 ô phía trước. Bị chặn bởi `rook_armor` và `pawn_rally`.
   - `executePawnForwardCapture` gọi `executeMove` nên sẽ kích hoạt tiến trình ăn quân & check `queen_immortal`.
5. **`pawn_revive` (Hồi Sinh Tốt)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Triệu hồi 1 Tốt ở ô trống bất kỳ trên hàng xuất phát (`size - 2` với Trắng, `1` với Đen).
6. **`rook_armor` (Xe Bọc Thép)** | `passive`
   - Xe (kể cả quân dung hợp có `r`) miễn nhiễm bị **Tốt địch** ăn (kể cả `pawn_forward_capture`).
7. **`pawn_armor` (Tốt Giáp Sắt)** | `passive`
   - Tốt miễn nhiễm với bắt qua đường (`enPassant`).
8. **`pawn_double_step` (Tốt Đột Kích)** | `active` | Free | `stalemateRole: 'unlocks_move'`
   - Đẩy 1 Tốt tiến thẳng 1 ô vào ô trống (có auto-promote nếu chạm hàng phong cấp).
9. **`pawn_guard` (Tốt Hộ Vệ)** | `passive`
   - Nếu có ít nhất 1 Tốt đồng minh trong vùng 3×3 quanh Vua, Vua miễn nhiễm bị chiếu/ăn bởi **Tốt địch**.
10. **`pawn_diagonal_step` (Tốt Chéo)** | `active` | Free | `stalemateRole: 'unlocks_move'`
    - Cho 1 Tốt đi chéo 1 ô phía trước vào ô trống.
11. **`pawn_rally` (Tốt Đồng Tâm)** | `passive`
    - 2 Tốt đứng ngang cạnh nhau (`dc = ±1`) miễn nhiễm bị **Tốt địch** ăn.
12. **`bishop_step` (Tượng Lách)** | `active` | Free | `stalemateRole: 'unlocks_move'`
    - Tượng (hoặc quân dung hợp có `b`) bước 1 ô thẳng/ngang vào ô trống.
13. **`rook_nudge` (Xe Đẩy)** | `active` | Free | `stalemateRole: 'unlocks_move'`
    - Xe (hoặc quân dung hợp có `r`) bước 1 ô chéo vào ô trống.
14. **`king_sidestep` (Vua Né Đòn)** | `active` | Free | `stalemateRole: 'unlocks_move'`
    - Vua bước 1 ô trống **an toàn** (không bị tấn công).

### 4.2. Trung cấp (`uncommon`) — 9 Buff
1. **`knight_step` (Mã Cận Chiến)** | `passive` | `maxUses: 2`
   - Mã đi thêm 1 ô ngang/dọc vào ô trống (không ăn quân). Trừ 1 lần khi dùng (`buffTag === 'Mã Cận Chiến'`).
2. **`bishop_pierce` (Tượng Bóng Tối)** | `passive` | `maxUses: 2`
   - Tượng đi xuyên/ăn xuyên tối đa 1 quân đồng minh trên đường chéo.
3. **`swap_allies` (Hoán Đổi Vị Trí)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Đổi chỗ 2 quân đồng minh bất kỳ (kể cả Vua — cần test có để Vua rơi vào thế bị chiếu không).
4. **`freeze_enemy` (Đóng Băng)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Khóa 1 quân địch (trừ Vua) trong 1 lượt (`frozenForTurns: 1`). Chỉ dùng được khi đối phương có `>= 2` quân di chuyển được.
5. **`knight_double_jump` (Mã Song Hành)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Mã nhảy 2 bước chữ L liên tiếp: bước 1 có thể ăn quân (trừ Vua), bước 2 bắt buộc ô trống (chấp nhận ô vừa rời đi `vacatedPos`).
6. **`bishop_shadow` (Tượng Phản Chiếu)** | `passive` | `maxUses: 1`
   - Tượng nảy/phản chiếu đường chéo khi chạm biên dọc (`c === 0` hoặc `c === cols - 1`).
7. **`rook_castle_any` (Nhập Thành Tự Do)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Hoán đổi trực tiếp vị trí Vua và 1 Xe đồng minh (bỏ qua luật nhập thành chuẩn, hủy quyền nhập thành).
8. **`knight_aura` (Mã Uy Hiếp)** | `passive`
   - Quân địch trong vùng 3×3 quanh Mã (hoặc quân dung hợp có `n`): Xe/Tượng/Hậu chỉ đi tối đa 2 ô, Tốt không thể tiến 2 ô.
9. **`pawn_promote_early` (Tốt Tiền Phong)** | `passive`
   - Tốt phong cấp sớm ở hàng áp chót (`r === 1` với Trắng, `r === size - 2` với Đen).

### 4.3. Cao cấp (`rare`) — 5 Buff
1. **`rook_pierce` (Xe Xuyên Phá)** | `passive` | `maxUses: 3`
   - Xe đi xuyên qua tối đa 1 Tốt đồng minh trên hàng/cột. Chỉ trừ lần dùng khi **ăn quân** qua đường xuyên (`usedPierce && capturedPiece`).
2. **`rook_snipe` (Bắn Tỉa)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Điều kiện: có 2 Xe liên kết (không có quân cản trên cùng hàng/cột) VÀ ít nhất 1 Xe ở hàng cuối.
   - Bắn hạ từ xa 1 Tốt, Mã hoặc Tượng địch trên đường thẳng của 1 trong 2 Xe.
3. **`double_turn` (Lượt Kép)** | `active` | Free | `stalemateRole: 'never'`
   - Đặt `extraTurnPending = true`. Sau nước đi tiếp theo, vẫn giữ lượt nhưng `extraTurnNoCapture = true` (không được ăn quân ở lượt phụ).
4. **`rook_rampage` (Xe Càn Quét)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Xe tiêu diệt ngay 1 quân địch (trừ Vua) trên đường thẳng, **giữ nguyên vị trí Xe**.
5. **`queen_blink` (Hậu Tốc Biến)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Hậu dịch chuyển tức thời tới 1 ô trống **an toàn**.

### 4.4. Tối thượng (`ultimate`) — 6 Buff
1. **`queen_immortal` (Hậu Bất Tử)** | `passive` | `maxUses: 1`
   - Khi Hậu bị ăn, tìm ô trống an toàn ở hàng 1 → hàng 2 để dịch chuyển thoát chết và mất buff.
   - Nếu cả 2 hàng đều kín -> tự động **biến đổi thành `instant_promote`**.
2. **`queen_frenzy` (Hậu Truy Kích)** | `passive`
   - Khi Hậu ăn quân địch, nếu trong vùng 3×3 quanh vị trí **trước khi ăn** của Hậu có `>= 1` Mã/Tượng **và** `>= 2` Tốt đồng minh -> được đi thêm 1 nước **không ăn quân**.
3. **`meteor_strike` (Thiên Thạch)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Phá hủy ngay 1 quân địch bất kỳ (trừ Vua & Hậu).
4. **`instant_promote` (Phong Hậu Tức Thì)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Phong 1 Tốt thành Hậu bằng cách hi sinh `(1 Mã/Tượng + 2 Tốt)` hoặc `(1 Xe + 1 Tốt)`.
   - Mỗi lần dùng tiếp theo (`instantPromoteUses[color]`), số Tốt cần hi sinh tăng thêm **+1**.
5. **`void_banish` (Phong Ấn Hư Không)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Trục xuất tối đa 2 quân địch (trừ Vua & Hậu) khỏi bàn cờ trong 6 lượt đi của bên địch (`turnsLeft: 6`).
   - Hết hạn: hồi sinh theo thứ tự hàng 1 → hàng 2 → hàng 3 (an toàn) → bất kỳ ô trống nào.
6. **`celestial_judgment` (Thiên Phạt)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
   - Khóa vĩnh viễn 1 ô trống (`sanctifiedSquares`, không có `pliesLeft`). Đối phương không thể đi vào ô này. Bị xóa nếu Vua của chủ sở hữu bị bắt.

### 4.5. Đặc biệt (`special` — Độc quyền Event) — 1 Buff
- **`piece_fusion` (Dung Hợp)** | `active` | Tốn lượt | `stalemateRole: 'turn_move'`
  - Xem mục 8 bên dưới.

---

## 5. Danh sách 19 Event (`src/engine/events.ts`)

Xảy ra ngẫu nhiên (không lặp lại) sau mỗi **15 nước đi hoàn chỉnh** (`EVENT_TRIGGER_INTERVAL = 15`).

1. **`pawn_march`**: Cấp `canRetreat` vĩnh viễn cho mọi Tốt 2 bên.
2. **`double_sprint`**: Bật `pawnSprintActive` cho cả 2 bên.
3. **`supply_reroll`**: +2 lượt reroll cho cả 2 bên.
4. **`pawn_rebirth`**: Mỗi bên hồi sinh 1 Tốt ngẫu nhiên ở hàng xuất phát.
5. **`mutual_common_gift`**: Thả 1 hộp quà Buff Trung cấp (`uncommon`) ở ô trống ưu tiên giữa bàn.
6. **`mutual_uncommon_gift`**: Thả 1 hộp quà Buff Tối thượng (`ultimate`) — ai ăn nhận **ngẫu nhiên** 1 Buff Tối thượng.
7. **`mutual_freeze_center`**: Đóng băng 1 lượt mọi quân (trừ Vua) ở hàng 4 & 5, trừ cột biên (`a` và cột cuối).
8. **`mutual_pawn_shield`**: Cả 2 bên nhận `pawn_rally` nếu chưa có.
9. **`swap_wings`**: Lật gương toàn bộ bàn cờ trái ↔ phải, hủy quyền nhập thành, xóa en passant.
10. **`no_capture_truce`**: Cấm ăn quân trong 6 nửa nước (`pliesLeft: 6`), trừ khi không còn nước nào khác.
11. **`swift_winds`**: Tượng, Xe, Hậu chỉ đi tối đa 3 ô trong 8 nửa nước (`pliesLeft: 8`).
12. **`knight_swap_all`**: Đổi toàn bộ Mã ↔ Tượng của 2 bên.
13. **`meteor_rain_pawns`**: Chọn ngẫu nhiên 4 ô (bỏ qua Vua/Hậu/quân dung hợp có Q hoặc K) thả thiên thạch.
14. **`mutual_double_turn`**: Tặng 1 `double_turn` cho cả 2 bên.
15. **`chaos_swap_pair`**: Mỗi bên đổi chỗ ngẫu nhiên 1 cặp quân đồng minh (trừ Vua).
16. **`expand_board_9x9`**: Mở rộng bàn cờ từ 8×8 lên 9×9 (thêm 1 hàng trống ở giữa + 1 cột `i`). Không lặp lại nếu `boardSize >= 9`.
17. **`mutual_fusion_gift`**: Tặng 1 `piece_fusion` cho cả 2 bên.
18. **`cannon_siege`**: Kích hoạt Pháo Đài 2×2.
19. **`hero_gift_box`**: Cấp HP toàn bàn, thêm 4 hàng trống ở giữa bàn cờ, thả 10 hộp quà Anh Hùng ở 2 hàng chính giữa.

---

## 6. Hệ thống Anh Hùng (`src/engine/heroEngine.ts`)

- **HP gốc**: Vua `50`, Hậu `30`, Xe `20`, Mã/Tượng `15`, Tốt `10`, Anh Hùng `100`.
- **Cầm hộp quà (`heroGiftsHeld`)**:
  - Đến lượt chủ sở hữu: quân vừa di chuyển mất **2 HP**, các quân cầm quà khác mất **1 HP**.
  - Nếu cầm đủ `>= 4` hộp quà còn sống -> kích hoạt `heroAscensionPending`, hi sinh 4 quân cầm quà để triệu hồi **Anh Hùng Thiên Thạch** (`type: 'q'`, `hp: 100`, `heroEnergy: 0/100`) vào ô trống an toàn bất kỳ.
- **Năng lượng**: Mỗi nước đi của bên mình, Anh Hùng còn sống hồi **+5 NL** (trừ lượt vừa dùng kỹ năng).
- **5 Kỹ năng của Anh Hùng Thiên Thạch**:
  1. `meteor_burn` (**20 NL**): Ám lửa 1 quân địch, mất **5 HP/nửa nước** trong 4 nửa nước.
  2. `meteor_fire_zone` (**30 NL**): Tạo vùng lửa 2×2, mất **5 HP/nửa nước** trong 3 nửa nước.
  3. `meteor_rain_10` (**50 NL**): 10 thiên thạch rơi ngẫu nhiên vào quân địch (Tốt mất 70% maxHP, quân khác mất 30% maxHP).
  4. `meteor_strike` (**60 NL**): Tiêu diệt tức thì 1 quân địch (trừ Vua & Hậu).
  5. `meteor_great_sword` (**100 NL**): Diệt ngay 3 Tốt địch ngẫu nhiên + gây 60% maxHP cho mọi quân địch còn lại.

---

## 7. Pháo Đài 2×2 (`cannon_siege`)

- Mỗi đội có 1 khẩu Pháo (`ammoLeft: 5`, `cooldownMoves: 0`, `readyThisTurn: false`).
- Sau mỗi 4 nước thường (`cooldownMoves >= 4`) -> lượt thứ 5 bật `readyThisTurn = true`.
- Nếu bỏ qua không bắn ở lượt 5 -> mất cửa sổ bắn (không mất đạn), reset cooldown về 0.
- **Mục tiêu hợp lệ (`canTargetWithCannon`)**:
  - Quân địch: trừ Vua, Hậu, Xe, và **quân dung hợp**.
  - Ô trống hoặc bất kỳ quân đồng minh nào: tạo hố cấm (`sanctifiedSquares`) tồn tại **6 nửa nước** (`pliesLeft: 6`).

---

## 8. Dung Hợp Quân Cờ (`piece_fusion`)

- Chỉ ghép 2 quân đồng minh **khác loại** (không trùng `fusionTypes`, không chứa Vua).
- **Hậu chỉ được ghép với Mã** (và phải là Mã thuần, đồng thời hi sinh thêm `1 quân [N,B,R,Q]` hoặc `2 Tốt`).
- Quân dung hợp **không được nhập thành** và **không được phong cấp** (trừ ngoại lệ `Bishop+Pawn` chạm hàng cuối ở ô **khác màu** với Tượng ban đầu).
- Nếu có Tượng trong quân dung hợp: chỉ đi chéo được khi đang đứng trên màu ô gốc (`fusionBishopColors`).
- Quân dung hợp không thể tự ăn Vua (`!forAttackCheck && isFusedPiece(piece) => filter captured.type !== 'k'`).

---

## 9. Bot AI & Analysis Engine (`src/engine/botAI.ts`, `src/engine/analysisEngine.ts`)

- **Bot AI**:
  - ELO `400–2600`, map tuyến tính sang `skillLevel (0–20)`, `depth (1–14)`, `moveTimeMs (180–1100ms)`, `skillUseChance (0.35–1.0)`.
  - Chấm điểm buff theo ngữ cảnh bàn cờ (`getBuffScore`): trừ điểm nặng nếu không có quân tương ứng (vd: không còn Hậu thì trừ điểm `queen_immortal`).
  - Có `getEmergencySkillAction` để tránh bị kẹt khi hết nước cờ thường.
- **Analysis Engine**:
  - Chuẩn hóa điểm Stockfish sang Win% bằng hàm logistic.
  - Tính độ chính xác nước đi bằng hàm mũ, độ chính xác toàn ván là trung bình cộng + trung bình điều hòa (`0.5 * AM + 0.5 * HM`).
  - Phân loại: `book`, `great`, `best`, `excellent`, `good`, `inaccuracy`, `mistake`, `miss`, `blunder`, `variant`.

---

## 10. Checklist Edge Cases ưu tiên cho phần mềm test

1. **Bàn cờ mở rộng (`9×9` và `hero_gift_box`)**:
   - Kiểm tra `premove.ts` (`inBounds` mặc định `8`).
   - Kiểm tra `posToAlgebraic` (chỉ có `abcdefghi`).
   - Kiểm tra `knight_double_jump`, `rook_rampage`, `queen_blink` trong `activeSkills.ts` đang dùng `state.board.length` cho cả hàng và cột (có thể lỗi khi bảng hình chữ nhật `12×8`).
2. **Tương tác `rook_armor` / `pawn_rally` / `pawn_guard` với quân Dung Hợp**:
   - Đảm bảo mọi buff dùng `pieceHasType` nhất quán.
3. **`executeMove` với `queen_immortal`**:
   - Kiểm tra trường hợp cả hàng 1 và hàng 2 đều kín -> có chuyển sang `instant_promote` đúng không?
4. **Dùng `double_turn` kết hợp buff chủ động tốn lượt**:
   - Kiểm tra `extraTurnNoCapture` và `fullMoveNumber` có tăng sai không.
5. **Mất Vua (`kingCaptured`) + `banishedPieces` / `sanctifiedSquares` / `heroAscensionPending`**:
   - Đảm bảo các trạng thái này không làm kẹt lượt hoặc crash.
6. **Pháo Đài 2×2**:
   - Kiểm tra bắn vào quân đồng minh có tạo đúng hố cấm `pliesLeft: 6` và hết hạn sau 6 nửa nước không.
7. **Stalemate giả**:
   - Có `pawn_sprint` hoặc `pawn_retreat` nhưng kích hoạt lên vẫn không tạo ra nước đi hợp lệ -> `canEscapeStalemate` phải trả `false`.

---

## 11. Thông báo sửa lỗi & Danh sách cần test (Bản cập nhật QA)

### 11.1. Các lỗi đã sửa

#### BUG-01 — Dòng mô tả "Lượt Kép" (và các Buff dùng 1 lần) bị kẹt trong khay Buff
- **File đã sửa**: `src/components/RightPanel.tsx`
- **Nguyên nhân**: State `hoveredBuff` hiển thị dòng mô tả màu xám dưới khay Buff. Khi người chơi bấm **Dùng** trên **⏩ Lượt Kép** (hoặc bất kỳ Buff tiêu hao nào), thẻ Buff biến mất khỏi DOM **trước khi** `onMouseLeave` kịp chạy, khiến `hoveredBuff` bị kẹt lại kể cả khi reset bàn (**Xếp chuẩn** / **Xóa sạch**) hoặc chạy Event.
- **Cách sửa**: Thêm `useEffect` theo dõi `game.buffs.w`, `game.buffs.b` và `hoveredBuff`; tự động reset `hoveredBuff = null` ngay khi Buff đó không còn trong khay của cả hai bên.

#### BUG-02 — Lịch sử nước đi ghi sai số hàng (rank) cho 12 kỹ năng khi bàn cờ lớn hơn 8 hàng (`9×9`, `12×8`, `13×9`)
- **File đã sửa**: `src/engine/chessEngine.ts`
- **Nguyên nhân**: 12 vị trí gọi `posToAlgebraic(pos)` không truyền tham số `size`, khiến hàm dùng mặc định `size = 8` → trên bàn `12×8` lệch 4 hàng (`d-3→h1`, `xh7`, `g-3→h-1→g1`), trên bàn `9×9` lệch 1 hàng.
- **Cách sửa**: Truyền `size = getBoardSize(state.board)` vào toàn bộ 12 hàm kỹ năng:
  1. `executePawnRetreatAssign` (`Tốt Lùi Bước`)
  2. `executePawnSidestep` (`Bước Nhảy Tốt`)
  3. `executePawnRevive` (`Hồi Sinh Tốt`)
  4. `executeSwapAllies` (`Hoán Đổi Vị Trí`)
  5. `executePieceStep` (`Hậu Tốc Biến`, `Tượng Lách`, `Xe Đẩy`, `Tốt Đột Kích`, `Tốt Chéo`, `Vua Né Đòn`)
  6. `executeKnightDoubleJump` (`Mã Song Hành`)
  7. `executeRookCastleAny` (`Nhập Thành Tự Do`)
  8. `executeRookRampage` (`Xe Càn Quét`)
  9. `executeFreezeEnemy` (`Đóng Băng`)
  10. `executeSnipeOrMeteor` (`Bắn Tỉa`, `Thiên Thạch`)
  11. `executeInstantPromote` (`Phong Hậu Tức Thì`)
  12. `executeCelestialJudgment` (`Thiên Phạt`)
- **Kiểm tra biên dịch**: `npx tsc -b` đã pass (exit code `0`, không còn lỗi TypeScript).

### 11.2. Danh sách tất cả các hạng mục cần test lại / test mới

#### A. Hồi quy bắt buộc (Re-test 2 lỗi vừa sửa)
- [ ] **BUG-01 (`BUFF-GIAO-DI-N-001`)**:
  - Dùng `⏩ Lượt Kép` → đi nước 1 → đi nước 2 (không ăn quân) → chuyển lượt sang Đen.
  - Kiểm tra: Khay Buff **không còn** dòng mô tả `Lượt Kép` màu xám, không còn banner `Nước đi thứ 2`.
  - Thử lặp lại khi bấm **Xếp chuẩn** / **Xóa sạch** / mất Vua trong lúc đang hover chuột vào 1 Buff dùng 1 lần (`⚡ Tốt Thần Tốc`, `🗡️ Tốt Xung Phong`, `☄️ Thiên Thạch`).
- [ ] **BUG-02 (`SKILL-*-12X8` và `9×9`)**:
  - Bàn **12×8** (Event `🎁 Hộp Quà Anh Hùng`):
    - `✨ Hậu Tốc Biến`: Hậu `d1 → h5` phải ghi `[d1→h5]`.
    - `🚜 Xe Càn Quét`: Xe `h1` diệt Tốt `h11` phải ghi `[Càn Quét xh11]`.
    - `🐎 Mã Song Hành`: Mã `g1 → h3 → g5` phải ghi `[Mã g1→h3→g5]`.
    - Kiểm tra thêm trên bàn 12×8: `Tốt Lùi Bước`, `Bước Nhảy Tốt`, `Hồi Sinh Tốt`, `Hoán Đổi Vị Trí`, `Nhập Thành Tự Do`, `Đóng Băng`, `Bắn Tỉa`, `Thiên Thạch`, `Phong Hậu Tức Thì`, `Thiên Phạt`, `Tượng Lách`, `Xe Đẩy`, `Tốt Đột Kích`, `Tốt Chéo`, `Vua Né Đòn`.
  - Bàn **9×9** (Event `📐 Mở Rộng Chiến Trường`):
    - Kiểm tra tọa độ lịch sử cho các kỹ năng trên, đảm bảo đúng hàng `1–9` và cột `a–i` (không lệch 1 hàng).

#### B. Toàn bộ Buff chưa xác nhận test đầy đủ
- **Sơ cấp (`common`)**:
  - [ ] `pawn_retreat`: Gắn tối đa 2 Tốt lùi 1 ô; mất `canRetreat` khi mất Vua.
  - [ ] `pawn_sidestep`: Dịch trái/phải vào ô trống, tốn lượt.
  - [ ] `pawn_forward_capture`: Ăn thẳng 1 ô; bị chặn bởi `rook_armor` và `pawn_rally`; có tính tiến độ ăn quân & kích hoạt `queen_immortal`.
  - [ ] `pawn_revive`: Triệu hồi Tốt ở hàng xuất phát (test cả trên bàn 8×8, 9×9, 12×8).
  - [ ] `pawn_armor`: Chặn bắt qua đường (En Passant).
  - [ ] `pawn_double_step`: Đẩy thẳng 1 ô miễn phí; auto-promote khi chạm hàng cuối.
  - [ ] `pawn_guard`: Có Tốt trong 3×3 quanh Vua → chặn chiếu/ăn bởi Tốt địch (nhưng không chặn quân khác).
  - [ ] `pawn_diagonal_step`: Đi chéo 1 ô trống miễn phí.
  - [ ] `pawn_rally`: 2 Tốt ngang cạnh nhau chặn Tốt địch ăn (nhưng Mã/Tượng/Xe/Hậu vẫn ăn được).
  - [ ] `bishop_step`: Tượng bước 1 ô thẳng/ngang miễn phí.
  - [ ] `rook_nudge`: Xe bước 1 ô chéo miễn phí.
  - [ ] `king_sidestep`: Vua bước 1 ô trống **an toàn** miễn phí.
- **Trung cấp (`uncommon`)**:
  - [ ] `knight_step`: Mã đi 1 ô ngang/dọc ô trống (không ăn), tối đa 2 lần.
  - [ ] `bishop_pierce`: Tượng đi/ăn xuyên 1 quân đồng minh, tối đa 2 lần.
  - [ ] `swap_allies`: Đổi chỗ 2 quân đồng minh (kiểm tra trường hợp đổi Vua có bị lỗi tự rơi vào chiếu không).
  - [ ] `freeze_enemy`: Khóa 1 quân địch (trừ Vua) 1 lượt; không dùng được khi địch còn < 2 quân di chuyển được.
  - [ ] `knight_double_jump`: Nhảy 2 bước (bước 1 có thể ăn trừ Vua, bước 2 ô trống kể cả ô xuất phát ban đầu).
  - [ ] `bishop_shadow`: Nảy qua biên dọc (`a`/`h`/`i`), tối đa 1 lần.
  - [ ] `rook_castle_any`: Đổi chỗ Vua và 1 Xe bất kỳ, hủy quyền nhập thành.
  - [ ] `knight_aura`: Quân địch trong 3×3 quanh Mã bị giới hạn (Xe/Tượng/Hậu tối đa 2 ô, Tốt không đi 2 ô).
  - [ ] `pawn_promote_early`: Tốt phong cấp sớm ở hàng áp chót (`r=1` Trắng, `r=size-2` Đen).
- **Cao cấp (`rare`)**:
  - [ ] `rook_pierce`: Xe xuyên 1 Tốt đồng minh; chỉ trừ dùng khi **ăn quân** qua đường xuyên (3 lần).
  - [ ] `rook_snipe`: Cần 2 Xe liên kết + ít nhất 1 Xe hàng cuối; bắn hạ Tốt/Mã/Tượng địch thẳng hàng.
  - [ ] `rook_rampage`: Diệt 1 quân địch trên đường thẳng, giữ nguyên vị trí Xe.
  - [ ] `queen_blink`: Dịch chuyển Hậu tới ô trống an toàn.
- **Tối thượng (`ultimate`)**:
  - [ ] `queen_immortal`: Thoát chết về ô an toàn hàng 1→2; nếu kín cả 2 hàng → tự chuyển thành `instant_promote`.
  - [ ] `queen_frenzy`: Hậu ăn quân khi quanh vị trí cũ có ≥1 Mã/Tượng + ≥2 Tốt → thêm 1 nước không ăn quân.
  - [ ] `meteor_strike`: Phá hủy 1 quân địch (trừ Vua & Hậu).
  - [ ] `instant_promote`: Hi sinh (1 Mã/Tượng + 2 Tốt) hoặc (1 Xe + 1 Tốt); lần sau tăng +1 Tốt hi sinh.
  - [ ] `void_banish`: Trục xuất tối đa 2 quân địch (trừ Vua/Hậu) 6 lượt; hồi sinh theo quy tắc hàng 1→2→3 (an toàn)→bất kỳ.
  - [ ] `celestial_judgment`: Khóa vĩnh viễn 1 ô trống (chỉ mình đi được); xóa nếu Vua của chủ sở hữu bị bắt.
- **Đặc biệt (`special`)**:
  - [ ] `piece_fusion`: Cấm ghép Vua/trùng loại; Hậu chỉ ghép Mã (cần hi sinh 1 quân nhẹ/nặng hoặc 2 Tốt); giới hạn màu ô Tượng; không nhập thành; ngoại lệ phong cấp `Bishop+Pawn` khác màu.

#### C. Event, Pháo Đài, Anh Hùng & Cơ chế hệ thống
- [ ] **Toàn bộ 19 Event**: `pawn_march`, `double_sprint`, `supply_reroll`, `pawn_rebirth`, `mutual_common_gift`, `mutual_uncommon_gift`, `mutual_freeze_center`, `mutual_pawn_shield`, `swap_wings`, `no_capture_truce` (6 nửa nước), `swift_winds` (8 nửa nước), `knight_swap_all`, `meteor_rain_pawns`, `mutual_double_turn`, `chaos_swap_pair`, `expand_board_9x9`, `mutual_fusion_gift`, `cannon_siege`, `hero_gift_box`.
- [ ] **Pháo Đài 2×2**: 5 đạn, cooldown 5 nước, bỏ qua lượt 5 mất lượt bắn (không mất đạn), không bắn được Vua/Hậu/Xe/quân dung hợp địch, bắn ô trống/đồng minh tạo hố cấm 6 nửa nước.
- [ ] **Hệ thống Anh Hùng**: Cấp HP toàn bàn, mất 2 HP (đi) / 1 HP (đứng yên) khi giữ hộp, hi sinh 4 hộp triệu hồi Anh Hùng Thiên Thạch, hồi +5 NL/nước, 5 kỹ năng (`meteor_burn`, `meteor_fire_zone`, `meteor_rain_10`, `meteor_strike`, `meteor_great_sword`).
- [ ] **Stalemate giả**: Có `pawn_sprint` / `pawn_retreat` nhưng dùng xong vẫn không có nước đi hợp lệ → phải trả kết quả Hòa đúng.
- [ ] **Premove trên bàn 9×9 / 12×8**: Kiểm tra khi chơi Bot hoặc Online (nếu có điều kiện tái hiện).
