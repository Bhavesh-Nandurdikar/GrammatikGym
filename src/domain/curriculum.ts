export type CurriculumSkill = {
  id: string;
  title: string;
  objective: string;
};

export type CurriculumGroup = {
  id: string;
  title: string;
  skills: CurriculumSkill[];
};
