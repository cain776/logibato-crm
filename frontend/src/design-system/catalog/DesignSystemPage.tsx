import { useState } from "react";
import {
  ActionToolbar,
  Button,
  BulkUploadCard,
  BulkUploadFile,
  Card,
  CardHeader,
  DataTable,
  DateTimePicker,
  FilePicker,
  FilterPanel,
  InfoTip,
  Icon,
  Modal,
  MultiSelect,
  NumberInput,
  Select,
  SectionNavigation,
  SegmentedControl,
  StatusBadge,
  Tabs,
  TextInput,
  type DataColumn,
  type RowSelectionState,
  type SortingState,
} from "../index";
import "./catalog.css";
import { compareCellText } from "../components/table-model";
import { SelectComparison } from "./SelectComparison";
import { Sidebar } from "../layout/AppShell";

const tabs = [
  { id: "controls", label: "입력·선택·버튼" },
  { id: "data", label: "표·상태·팝업" },
  { id: "foundations", label: "디자인 토큰" },
] as const;
type Section = (typeof tabs)[number]["id"];
const options = [
  { value: "first", label: "첫 번째 항목" },
  { value: "second", label: "두 번째 항목" },
];
const detailSections = ["상단 제목 구역", "추가 구역"] as const;
const exampleRows = [
  { id: "1", name: "기본 행", quantity: 500 },
  { id: "2", name: "두 번째 행", quantity: 120 },
];
const columns: DataColumn<(typeof exampleRows)[number]>[] = [
  {
    id: "name",
    title: "항목",
    width: 260,
    grow: 1,
    getText: (row) => row.name,
  },
  {
    id: "quantity",
    title: "수량",
    width: 150,
    contentAlign: "right",
    getText: (row) => String(row.quantity),
  },
];

/** 업무 세션·API 없이 실제 공통 부품과 지원 상태를 확인하는 기준 화면임. */
export function DesignSystemPage() {
  const [section, setSection] = useState<Section>("controls");
  const [brandCollapsed, setBrandCollapsed] = useState(false);
  const [showPagination, setShowPagination] = useState(true);
  const [selected, setSelected] = useState("");
  const [selectedValues, setSelectedValues] = useState<string[]>([]);
  const [externalSearch, setExternalSearch] = useState("");
  const [text, setText] = useState("");
  const [number, setNumber] = useState("12345.6700");
  const [dateTime, setDateTime] = useState("");
  const [date, setDate] = useState("");
  const [choice, setChoice] = useState("all");
  const [innerTab, setInnerTab] = useState<"detail" | "sop">("detail");
  const [fileName, setFileName] = useState("");
  const [dialog, setDialog] = useState(false);
  const [wideDialog, setWideDialog] = useState(false);
  const [headerSpacing, setHeaderSpacing] = useState<"normal" | "compact">(
    "normal",
  );
  const [tableState, setTableState] = useState("normal");
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [selectionMode, setSelectionMode] = useState<"none" | "multiple">(
    "multiple",
  );
  const [sorting, setSorting] = useState<SortingState>([]);
  const order = sorting[0];
  const sortColumn = columns.find((column) => column.id === order?.id);
  const tableRows =
    order && sortColumn
      ? [...exampleRows].sort(
          (left, right) =>
            compareCellText(
              sortColumn.getText(left),
              sortColumn.getText(right),
            ) * (order.desc ? -1 : 1),
        )
      : exampleRows;
  return (
    <div className="ds-catalog">
      <Tabs
        label="디자인 시스템 분류"
        idPrefix="design-system"
        panelId="design-system-panel"
        items={tabs}
        value={section}
        onChange={setSection}
      />
      <div
        id="design-system-panel"
        role="tabpanel"
        aria-labelledby={`design-system-${section}`}
      >
        {section === "controls" && (
          <div className="ds-catalog-stack">
            <Card aria-label="버튼 기준">
              <CardHeader title="버튼" />
              <div className="ds-catalog-row">
                <Button>기본</Button>
                <Button variant="primary">주요 작업</Button>
                <Button variant="danger">삭제</Button>
                <Button variant="ghost">보조 작업</Button>
                <Button size="sm">작은 버튼</Button>
                <Button disabled>비활성</Button>
                <InfoTip
                  label="도움말 아이콘"
                  content="마우스를 올리거나 키보드로 포커스하면 설명을 표시합니다. 클릭하면 설명이 유지되며 다시 클릭하거나 바깥 클릭·Escape로 닫습니다."
                />
              </div>
            </Card>
            <Card aria-label="작은 내부 탭 기준">
              <CardHeader title="작은 내부 탭" />
              <div className="ds-catalog-stack">
                <Tabs
                  size="sm"
                  label="내부 내용"
                  idPrefix="compact-tab"
                  panelId="compact-tab-panel"
                  items={[
                    { id: "detail", label: "회원 상세" },
                    { id: "sop", label: "SOP" },
                  ]}
                  value={innerTab}
                  onChange={setInnerTab}
                />
                <div
                  id="compact-tab-panel"
                  role="tabpanel"
                  aria-labelledby={`compact-tab-${innerTab}`}
                >
                  {innerTab === "detail" ? "회원 상세 내용" : "SOP 문서 내용"}
                </div>
              </div>
            </Card>
            <Card aria-label="방식 선택 기준">
              <CardHeader title="방식 선택" />
              <div className="ds-catalog-row">
                <SegmentedControl
                  label="기본 방식 선택"
                  showLabel
                  value={choice}
                  onValueChange={setChoice}
                  options={[
                    { value: "all", label: "전체" },
                    { value: "some", label: "일부" },
                  ]}
                />
                <SegmentedControl
                  label="비활성 방식 선택"
                  showLabel
                  disabled
                  value="all"
                  onValueChange={() => {}}
                  options={[
                    { value: "all", label: "전체" },
                    { value: "some", label: "일부" },
                  ]}
                />
              </div>
            </Card>
            <Card aria-label="선택박스 기준">
              <CardHeader title="선택박스" />
              <div className="ds-catalog-row">
                <Select
                  label="기본 선택"
                  width="standard"
                  value={selected}
                  onValueChange={setSelected}
                  options={options}
                  placeholder="선택하세요"
                />
                <Select
                  label="검색 선택"
                  width="large"
                  desktopWidth="standard"
                  value={selected}
                  onValueChange={setSelected}
                  options={options}
                  searchable
                  placeholder="항목 검색"
                />
                <Select
                  label="오류 선택"
                  width="standard"
                  value=""
                  onValueChange={() => {}}
                  options={options}
                  error="항목을 선택하세요."
                />
                <Select
                  label="비활성 선택"
                  width="standard"
                  value="first"
                  onValueChange={() => {}}
                  options={options}
                  disabled
                />
                <Select
                  label="외부 검색 선택"
                  width="standard"
                  value={selected}
                  onValueChange={setSelected}
                  searchable
                  onSearchChange={setExternalSearch}
                  options={options.filter(
                    (item) =>
                      item.value === selected ||
                      item.label.includes(externalSearch),
                  )}
                  searchMessage="호출부가 검색 결과와 조회 상태를 전달하는 예제입니다."
                />
                <Select
                  label="중앙 정렬 선택"
                  width="standard"
                  desktopValueAlign="center"
                  value={selected}
                  onValueChange={setSelected}
                  options={options}
                  placeholder="중앙 정렬"
                />
              </div>
              <p className="lb-help-text">
                데스크톱에서는 클릭·키보드 포커스 모두 1px 테두리를 유지합니다.
                Tab·방향키·Enter·Escape로 확인할 수 있습니다.
              </p>
            </Card>
            <Card aria-label="입력 기준">
              <CardHeader title="입력·파일" />
              <div className="ds-catalog-row">
                <TextInput
                  label="기본 입력"
                  placeholder="입력하세요"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
                <TextInput
                  label="오류 입력"
                  placeholder="필수 입력"
                  error="값을 입력하세요."
                />
                <TextInput label="비활성 입력" value="비활성 상태" disabled />
                {window.matchMedia("(min-width: 601px)").matches && (
                  <>
                    <NumberInput
                      label="천 단위 숫자"
                      showLabel
                      value={number}
                      min={0}
                      onValueChange={setNumber}
                    />
                    <NumberInput
                      label="비활성 숫자"
                      showLabel
                      value="12345.6700"
                      disabled
                      onValueChange={() => {}}
                    />
                  </>
                )}
                <FilePicker
                  label="예제 파일"
                  fileName={fileName}
                  onChange={(e) => setFileName(e.target.files?.[0]?.name ?? "")}
                />
              </div>
            </Card>
            {window.matchMedia("(min-width: 601px)").matches && (
              <Card aria-label="날짜·시간 선택 기준">
                <CardHeader title="날짜·시간 선택" />
                <div className="ds-catalog-row">
                  <DateTimePicker
                    label="날짜와 시간"
                    value={dateTime}
                    onValueChange={setDateTime}
                  />
                  <DateTimePicker
                    label="필수 날짜와 시간"
                    showRequired
                    required
                    value={dateTime}
                    onValueChange={setDateTime}
                  />
                  <DateTimePicker
                    label="비활성 날짜와 시간"
                    disabled
                    value="2026-10-06T09:00"
                    onValueChange={() => {}}
                  />
                  <DateTimePicker
                    label="날짜만 선택"
                    mode="date"
                    value={date}
                    onValueChange={setDate}
                  />
                </div>
              </Card>
            )}
            <Card layout="form" aria-labelledby="ds-form-card-title">
              <CardHeader
                title="01. 기본정보"
                headingId="ds-form-card-title"
                headingLevel={3}
              />
              <div className="ds-catalog-form-fields">
                <TextInput
                  label="항목명"
                  showRequired
                  leadingLabel="항목명"
                  showLabel
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                />
                <Select
                  label="조건 선택"
                  showRequired
                  showLabel
                  value={selected}
                  onValueChange={setSelected}
                  options={options}
                  placeholder="조건을 선택하세요"
                />
                <MultiSelect
                  label="적용 항목"
                  showRequired
                  showLabel
                  searchable
                  allLabel="적용 항목 선택"
                  values={selectedValues}
                  options={options}
                  onChange={setSelectedValues}
                />
                <TextInput
                  label="기본 입력"
                  leadingLabel="기본 입력"
                  showLabel
                  placeholder="입력하세요"
                />
              </div>
            </Card>
            <div className="ds-catalog-section-layout" data-section-layout>
              <SectionNavigation
                idPrefix="ds-detail"
                sections={detailSections}
                label="상세 구역 목차 예제"
                desktopOnly
              />
              <div className="ds-catalog-section-content">
                <Card layout="section" aria-labelledby="ds-detail-section-0">
                  <CardHeader
                    title={detailSections[0]}
                    headingId="ds-detail-section-0"
                    headingTabIndex={-1}
                    headingLevel={3}
                    titleHelp="외곽 박스 없이 제목과 구분선으로 상세 팝업의 입력 구역을 나눕니다."
                  />
                  <div className="ds-catalog-form-fields ds-catalog-form-fields--section">
                    <TextInput
                      label="구역 항목명"
                      showLabel
                      placeholder="입력하세요"
                    />
                    <TextInput
                      label="구역 비활성 입력"
                      showLabel
                      value="비활성 상태"
                      disabled
                    />
                  </div>
                </Card>
                <Card
                  layout="section"
                  sectionTone="subtle"
                  aria-labelledby="ds-detail-section-1"
                >
                  <CardHeader
                    title={detailSections[1]}
                    headingId="ds-detail-section-1"
                    headingTabIndex={-1}
                    headingLevel={3}
                  />
                  <div className="ds-catalog-form-fields ds-catalog-form-fields--section">
                    <TextInput
                      label="추가 구역 항목명"
                      showLabel
                      placeholder="목차로 이동할 수 있습니다"
                    />
                  </div>
                </Card>
              </div>
            </div>
            <FilterPanel
              onSearch={(event) => event.preventDefault()}
              onReset={() => setText("")}
              titleHelp="검색 조건 제목 바로 오른쪽에서 처리 기준을 확인합니다."
            >
              <TextInput
                label="조회월 예제"
                type="month"
                defaultValue="2026-09"
                showLabel
              />
              <TextInput
                label="검색어"
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </FilterPanel>
            <BulkUploadCard
              title="파일 등록"
              desktopAlign="start"
              titleHelp={[
                {
                  title: "등록 조건",
                  text: "등록 조건과 처리 기준을 항목별로 구분해 확인합니다.",
                },
                {
                  title: "안내 확인",
                  text: "마우스를 올리거나 키보드로 포커스하면 안내가 표시됩니다.",
                },
              ]}
              label="파일 등록 안내 기준"
              legend="파일 등록 설정 예제"
              fields={[]}
              file={<BulkUploadFile label="등록 예제 파일" />}
              guidance={["XLSX·CSV · 최대 5MB · 최대 2,000행 · 브랜드 1개"]}
              submit={{ disabled: true }}
              onSubmit={(event) => event.preventDefault()}
            />
          </div>
        )}
        {section === "data" && (
          <div className="ds-catalog-stack">
            <SelectComparison />
            <Card aria-label="상태와 팝업 기준">
              <CardHeader title="상태·팝업" />
              <div className="ds-catalog-row">
                <StatusBadge>기본</StatusBadge>
                <StatusBadge tone="success">완료</StatusBadge>
                <StatusBadge tone="danger">오류</StatusBadge>
                <StatusBadge tone="info">안내</StatusBadge>
                <Button
                  onClick={() => {
                    setWideDialog(false);
                    setHeaderSpacing("normal");
                    setDialog(true);
                  }}
                >
                  팝업 열기
                </Button>
                <Button
                  onClick={() => {
                    setWideDialog(false);
                    setHeaderSpacing("compact");
                    setDialog(true);
                  }}
                >
                  제목 여백 축소 팝업 열기
                </Button>
                <Button
                  onClick={() => {
                    setWideDialog(true);
                    setHeaderSpacing("normal");
                    setDialog(true);
                  }}
                >
                  넓은 표 팝업 열기
                </Button>
                <Select
                  label="표 상태"
                  width="standard"
                  value={tableState}
                  onValueChange={setTableState}
                  options={[
                    { value: "normal", label: "정상" },
                    { value: "empty", label: "빈 목록" },
                    { value: "loading", label: "로딩" },
                    { value: "error", label: "오류" },
                  ]}
                />
                <Select
                  label="행 선택 방식"
                  width="standard"
                  value={selectionMode}
                  options={[
                    { value: "multiple", label: "여러 건 선택" },
                    { value: "none", label: "행 선택 없음" },
                  ]}
                  onValueChange={(value) => {
                    setSelectionMode(value as "none" | "multiple");
                    setSelection({});
                  }}
                />
                <Select
                  label="전체 건수 페이지 표시"
                  width="standard"
                  value={showPagination ? "show" : "hide"}
                  options={[
                    { value: "show", label: "전체 건수 페이지 표시" },
                    { value: "hide", label: "cursor 목록: 페이지 표시 없음" },
                  ]}
                  onValueChange={(value) => setShowPagination(value === "show")}
                />
              </div>
            </Card>
            <Card aria-labelledby="ds-compact-card-title">
              <CardHeader
                title="상세 카드 제목"
                headingId="ds-compact-card-title"
                headingLevel={3}
                density="compact"
              />
            </Card>
            <DataTable
              label="디자인 시스템 표"
              fitPageRows
              fitColumns
              columns={columns.map((column) =>
                column.id === "name"
                  ? {
                      ...column,
                      onActivate: () => setDialog(true),
                      actionDisplay: "text" as const,
                      actionUnderline: "always" as const,
                    }
                  : column,
              )}
              rows={tableState === "empty" ? [] : tableRows}
              getRowId={(row) => row.id}
              isHighlightedRow={(row) => row.id === "2"}
              contextMenu={(row) => [
                {
                  id: "detail",
                  label: `${row.name} 상세 보기`,
                  icon: "eye",
                  onSelect: () => setDialog(true),
                },
                {
                  id: "blocked",
                  label: "연결 전 작업",
                  icon: "settings",
                  disabledReason: "연결되지 않은 작업은 실행할 수 없습니다.",
                  separatorBefore: true,
                },
              ]}
              selection={selection}
              onSelectionChange={setSelection}
              selectionMode={selectionMode}
              toolbar={
                <ActionToolbar
                  summary="선택 방식 예제"
                  grouped={false}
                  selectedCount={
                    Object.values(selection).filter(Boolean).length
                  }
                  leadingActions={
                    selectionMode !== "none" && (
                      <Button
                        disabled={!Object.values(selection).some(Boolean)}
                        onClick={() => setDialog(true)}
                      >
                        선택 확인
                      </Button>
                    )
                  }
                  actions={[
                    {
                      id: "all-example",
                      label: "전체 확인",
                      scope: "all",
                      onClick: () => setDialog(true),
                    },
                  ]}
                />
              }
              sorting={sorting}
              onSortingChange={setSorting}
              loading={tableState === "loading"}
              error={
                tableState === "error" ? "표 오류 상태 예제입니다." : undefined
              }
              onRetry={() => setTableState("normal")}
              pagination={
                showPagination
                  ? {
                      pageIndex: 0,
                      pageSize: 20,
                      total: tableState === "empty" ? 0 : exampleRows.length,
                      disabled:
                        tableState === "loading" || tableState === "error",
                      onPageChange: () => {},
                      onPageSizeChange: () => {},
                    }
                  : false
              }
            />
          </div>
        )}
        {section === "foundations" && (
          <Card aria-label="디자인 토큰 기준">
            <CardHeader title="색상·글자·규격" />
            <div className="ds-catalog-row">
              {["primary", "info", "success", "danger"].map((tone) => (
                <div key={tone} className="ds-catalog-token">
                  <span
                    className={`ds-catalog-swatch ds-catalog-swatch--${tone}`}
                  />
                  <code>--lb-color-{tone}</code>
                </div>
              ))}
            </div>
            <div className="ds-catalog-copy">
              <h2>제목 · Pretendard</h2>
              <p>본문 · 한글 ABC 123</p>
              <p className="lb-help-text lb-help-text--plain">
                보조 문구 · 같은 역할의 글자는 같은 토큰을 사용합니다.
              </p>
              <p>
                기본 컨트롤 36px · 작은 컨트롤 28px · 데스크톱 선택박스 너비 136
                / 200 / 240px
              </p>
            </div>
            <div className="ds-catalog-row">
              <Sidebar
                brandLabel="로지바토 admin"
                navigation={[
                  {
                    id: "label-tones",
                    label: "메뉴 글자색",
                    icon: "home",
                    items: [
                      { id: "strong-label", label: "검은색 메뉴", labelTone: "strong" },
                      { id: "danger-label", label: "붉은색 메뉴", labelTone: "danger" },
                    ],
                  },
                ]}
                activeMenuId="strong-label"
                onNavigate={() => {}}
                user={{ name: "브랜드 예제" }}
                collapsed={brandCollapsed}
                mobile={false}
                onToggle={() => setBrandCollapsed((current) => !current)}
              />
            </div>
          </Card>
        )}
      </div>
      {dialog && (
        <Modal
          title="기본 팝업"
          size={wideDialog ? "wide" : "md"}
          headerSpacing={headerSpacing}
          headerActions={
            wideDialog ? (
              <Button>
                <Icon name="print" />
                헤더 동작 예제
              </Button>
            ) : undefined
          }
          onClose={() => setDialog(false)}
        >
          <p>Escape로 닫으면 실행 버튼으로 포커스가 돌아갑니다.</p>
          {wideDialog && (
            <table
              className="lb-simple-table lb-simple-table--bordered lb-simple-table--grouped"
              aria-label="공통 셀을 합친 표 예제"
            >
              <thead>
                <tr>
                  <th>묶음</th>
                  <th>항목</th>
                  <th>수량</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td rowSpan={2}>묶음 1</td>
                  <td>첫 번째 항목의 전체 원문</td>
                  <td className="is-number">1</td>
                </tr>
                <tr>
                  <td>두 번째 항목</td>
                  <td className="is-number">2</td>
                </tr>
              </tbody>
            </table>
          )}
          <InfoTip
            label="팝업 안 도움말"
            content={[
              {
                title: "안내 표시",
                text: "아이콘에 마우스를 올리거나 키보드로 포커스하면 즉시 표시합니다.",
              },
              {
                title: "안내 유지·닫기",
                text: "클릭하면 마우스가 벗어나도 유지됩니다. 다시 클릭하거나 바깥 클릭으로 닫습니다. Escape는 도움말만 닫습니다.",
              },
            ]}
          />
          <Select
            label="팝업 안 선택"
            value={selected}
            onValueChange={setSelected}
            searchable
            onSearchChange={setExternalSearch}
            options={options.filter(
              (item) =>
                item.value === selected || item.label.includes(externalSearch),
            )}
            placeholder="선택하세요"
          />
        </Modal>
      )}
    </div>
  );
}
